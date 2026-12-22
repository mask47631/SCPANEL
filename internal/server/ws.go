package server

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"strings"
	"time"

	"github.com/gorilla/websocket"

	"scpanel/internal/actions"
)

func sprintf(format string, args ...any) string { return fmt.Sprintf(format, args...) }

const (
	writeWait  = 10 * time.Second
	pongWait   = 70 * time.Second
	pingPeriod = 30 * time.Second
)

// handleWS 升级 WebSocket 并把该连接加入扇出集合。
func (s *Server) handleWS(w http.ResponseWriter, r *http.Request) {
	if !s.tokenOK(tokenFromRequest(r)) {
		// 握手阶段拒绝：用 401，浏览器会直接失败而不是弹窗
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		w.WriteHeader(http.StatusUnauthorized)
		_, _ = w.Write([]byte(`{"error":"令牌无效"}`))
		return
	}

	conn, err := s.upgrader.Upgrade(w, r, nil)
	if err != nil {
		return
	}

	c := &client{conn: conn, send: make(chan []byte, 64)}
	s.hub.add(c)
	s.logf("网页已连接（当前 %d 个）", s.hub.Count())

	// 握手：动作清单 + 黑名单 + 版本
	if h := s.hub.helloBytes(); h != nil {
		s.hub.sendTo(c, h)
	}

	go s.writePump(c)
	s.readPump(c)
}

// readPump 处理客户端上行：动作触发与心跳。
func (s *Server) readPump(c *client) {
	defer func() {
		s.hub.remove(c)
		s.logf("网页已断开（当前 %d 个）", s.hub.Count())
	}()

	c.conn.SetReadLimit(8192)
	_ = c.conn.SetReadDeadline(time.Now().Add(pongWait))
	c.conn.SetPongHandler(func(string) error {
		_ = c.conn.SetReadDeadline(time.Now().Add(pongWait))
		return nil
	})

	for {
		_, raw, err := c.conn.ReadMessage()
		if err != nil {
			return
		}

		var msg struct {
			Type      string `json:"type"`
			ID        string `json:"id"`
			Name      string `json:"name"`
			HoldMs    uint32 `json:"hold_ms"`
			Confirmed bool   `json:"confirmed"`
		}
		if err := json.Unmarshal(raw, &msg); err != nil {
			continue
		}

		switch msg.Type {
		case "ping":
			s.hub.sendTo(c, []byte(`{"type":"pong"}`))

		case "action":
			// 单连接限流：一个网页连点时不至于挤占其他网页的额度
			now := time.Now()
			if !c.lastAction.IsZero() && now.Sub(c.lastAction) < 200*time.Millisecond {
				s.hub.sendTo(c, actionResult(msg.ID, "RATE_LIMITED", "操作过快"))
				continue
			}
			c.lastAction = now

			status, detail := s.triggerAction(context.Background(), msg.Name, msg.HoldMs, msg.Confirmed)
			s.hub.sendTo(c, actionResult(msg.ID, status, detail))
		}
	}
}

func actionResult(id, status, message string) []byte {
	b, err := json.Marshal(map[string]string{
		"type":    "actionResult",
		"id":      id,
		"status":  status,
		"message": message,
	})
	if err != nil {
		return []byte(`{"type":"actionResult","status":"FAILED"}`)
	}
	return b
}

// writePump 把扇出的消息写回网页。
func (s *Server) writePump(c *client) {
	ticker := time.NewTicker(pingPeriod)
	defer func() {
		ticker.Stop()
		c.conn.Close()
	}()

	for {
		select {
		case msg, ok := <-c.send:
			_ = c.conn.SetWriteDeadline(time.Now().Add(writeWait))
			if !ok {
				_ = c.conn.WriteMessage(websocket.CloseMessage, []byte{})
				return
			}
			if err := c.conn.WriteMessage(websocket.TextMessage, msg); err != nil {
				return
			}

		case <-ticker.C:
			_ = c.conn.SetWriteDeadline(time.Now().Add(writeWait))
			if err := c.conn.WriteMessage(websocket.PingMessage, nil); err != nil {
				return
			}
		}
	}
}

// HelloMessage 构造握手消息。
func (s *Server) HelloMessage(telActions []any, gameVersion string) map[string]any {
	return map[string]any{
		"type":        "hello",
		"version":     s.version,
		"gameVersion": gameVersion,
		"actions":     telActions,
		// 需要二次确认的危险动作，前端据此渲染红色按钮
		"dangerous": actions.DangerousList(),
	}
}

// SplitHostPort 拆出端口，便于界面展示。
func SplitHostPort(listen string) (host, port string) {
	i := strings.LastIndex(listen, ":")
	if i < 0 {
		return listen, ""
	}
	return listen[:i], listen[i+1:]
}
