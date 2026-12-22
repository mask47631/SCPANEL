package server

import (
	"encoding/json"
	"sync"
	"time"

	"github.com/gorilla/websocket"
)

// client 是一个已连接的网页。
type client struct {
	conn *websocket.Conn
	send chan []byte
	// lastAction 用于单连接限流，避免一个网页刷屏导致全体被游戏限流
	lastAction time.Time
}

// Hub 维护所有网页连接，把一条游戏流扇出给 N 个网页。
type Hub struct {
	mu      sync.RWMutex
	clients map[*client]struct{}

	// hello 是握手消息，每个新连接都要发一份
	helloMu sync.RWMutex
	hello   []byte

	// Broadcast 每次推送的帧数统计（诊断用）
	frames uint64
}

func NewHub() *Hub {
	return &Hub{clients: make(map[*client]struct{})}
}

// SetHello 更新握手消息（动作清单、危险动作、版本等）。
func (h *Hub) SetHello(v any) {
	b, err := json.Marshal(v)
	if err != nil {
		return
	}
	h.helloMu.Lock()
	h.hello = b
	h.helloMu.Unlock()

	// 已连接的客户端也同步一份，动作清单可能随游戏版本变化
	h.Broadcast(b)
}

func (h *Hub) helloBytes() []byte {
	h.helloMu.RLock()
	defer h.helloMu.RUnlock()
	return h.hello
}

// Broadcast 把一帧推给所有网页。
// 全程持读锁：remove 需要写锁才能关闭 channel，
// 这样就不会出现「向已关闭 channel 发送」的 panic。
// 发送是非阻塞的（满了就丢），持读锁不会卡住写者。
func (h *Hub) Broadcast(b []byte) {
	h.mu.RLock()
	defer h.mu.RUnlock()

	for c := range h.clients {
		select {
		case c.send <- b:
		default:
			// 缓冲区满：丢掉这一帧。遥测是持续流，丢一帧比卡住整个管道好。
		}
	}
}

// BroadcastMessage 广播一条非帧消息（状态变化等）。
func (h *Hub) BroadcastMessage(v any) {
	b, err := json.Marshal(v)
	if err != nil {
		return
	}
	h.Broadcast(b)
}

// Count 返回当前连接的网页数。
func (h *Hub) Count() int {
	h.mu.RLock()
	defer h.mu.RUnlock()
	return len(h.clients)
}

func (h *Hub) add(c *client) {
	h.mu.Lock()
	h.clients[c] = struct{}{}
	h.mu.Unlock()
}

func (h *Hub) remove(c *client) {
	h.mu.Lock()
	if _, ok := h.clients[c]; ok {
		delete(h.clients, c)
		close(c.send)
	}
	h.mu.Unlock()
	c.conn.Close()
}

// sendTo 单独给某个网页发消息。
// 同样持读锁并确认客户端仍在集合里，避免向已关闭的 channel 发送。
func (h *Hub) sendTo(c *client, b []byte) {
	h.mu.RLock()
	defer h.mu.RUnlock()

	if _, ok := h.clients[c]; !ok {
		return
	}
	select {
	case c.send <- b:
	default:
	}
}
