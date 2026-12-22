package server

import (
	"context"
	"crypto/subtle"
	"encoding/json"
	"io/fs"
	"log"
	"net"
	"net/http"
	"strings"
	"sync"
	"time"

	"github.com/gorilla/websocket"
	"google.golang.org/protobuf/encoding/protojson"

	"scpanel/internal/actions"
	"scpanel/internal/config"
	"scpanel/internal/telemetry"
	"scpanel/web"
)

// Server 提供 HTTP + WebSocket 服务。
type Server struct {
	cfg     *config.Config
	tel     *telemetry.Client
	hub     *Hub
	version string

	upgrader websocket.Upgrader

	// 全局动作限流：避免多个网页同时点按钮把游戏端打到限流
	actMu   sync.Mutex
	lastAct time.Time

	// OnLog 把日志转给界面
	OnLog func(format string, args ...any)
}

func New(cfg *config.Config, tel *telemetry.Client, version string) *Server {
	s := &Server{
		cfg:     cfg,
		tel:     tel,
		hub:     NewHub(),
		version: version,
		upgrader: websocket.Upgrader{
			ReadBufferSize:  4096,
			WriteBufferSize: 16384,
			// 允许 GitHub Pages 等跨源页面连接；真正的访问控制靠令牌
			CheckOrigin: func(r *http.Request) bool { return true },
		},
	}
	return s
}

func (s *Server) Hub() *Hub { return s.hub }

func (s *Server) logf(format string, args ...any) {
	if s.OnLog != nil {
		s.OnLog(format, args...)
		return
	}
	log.Printf(format, args...)
}

// tokenOK 用常量时间比较令牌，避免时序侧信道。
func (s *Server) tokenOK(tok string) bool {
	if s.cfg.Token == "" {
		return false
	}
	return subtle.ConstantTimeCompare([]byte(tok), []byte(s.cfg.Token)) == 1
}

func tokenFromRequest(r *http.Request) string {
	if h := r.Header.Get("Authorization"); strings.HasPrefix(h, "Bearer ") {
		return strings.TrimSpace(h[6:])
	}
	return r.URL.Query().Get("token")
}

// Handler 返回 HTTP 路由。
func (s *Server) Handler() http.Handler {
	mux := http.NewServeMux()

	mux.HandleFunc("/ws", s.handleWS)
	mux.HandleFunc("/api/info", s.handleInfo)
	mux.HandleFunc("/api/inject", s.handleInject)
	mux.HandleFunc("/api/action", s.handleAction)

	// 内嵌前端
	dist, err := fs.Sub(web.Dist, "dist")
	if err != nil {
		s.logf("内嵌前端读取失败: %v", err)
		dist = emptyFS{}
	}
	mux.HandleFunc("/", s.staticHandler(dist))

	return withCORS(mux)
}

type emptyFS struct{}

func (emptyFS) Open(name string) (fs.File, error) { return nil, fs.ErrNotExist }

// withCORS 放行跨源访问。
// 面板要能从 GitHub Pages 跨域连回本机 exe；
// 真正的访问控制是令牌，不是同源策略。
func withCORS(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		origin := r.Header.Get("Origin")
		if origin == "" {
			origin = "*"
		}
		h := w.Header()
		h.Set("Access-Control-Allow-Origin", origin)
		h.Set("Vary", "Origin")
		h.Set("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
		h.Set("Access-Control-Allow-Headers", "Authorization, Content-Type")
		h.Set("Access-Control-Max-Age", "600")

		if r.Method == http.MethodOptions {
			w.WriteHeader(http.StatusNoContent)
			return
		}
		next.ServeHTTP(w, r)
	})
}

// staticHandler 提供内嵌前端。
// index.html 会被注入一个标记，让前端知道「本页由 exe 提供」，地址无需手填。
func (s *Server) staticHandler(dist fs.FS) http.HandlerFunc {
	indexRaw, _ := fs.ReadFile(dist, "index.html")

	return func(w http.ResponseWriter, r *http.Request) {
		name := strings.TrimPrefix(r.URL.Path, "/")
		if name == "" {
			name = "index.html"
		}

		if name == "index.html" {
			// 标记 + 禁用 HTML 缓存，避免 SW 更新后拿到旧壳
			html := strings.Replace(
				string(indexRaw),
				"<html lang=\"zh-CN\">",
				"<html lang=\"zh-CN\" data-scpanel=\"1\">",
				1,
			)
			w.Header().Set("Content-Type", "text/html; charset=utf-8")
			w.Header().Set("Cache-Control", "no-cache")
			w.Write([]byte(html))
			return
		}

		b, err := fs.ReadFile(dist, name)
		if err != nil {
			// SPA 回退
			w.Header().Set("Content-Type", "text/html; charset=utf-8")
			w.Header().Set("Cache-Control", "no-cache")
			w.Write(indexRaw)
			return
		}

		// 带哈希的构建产物可以长缓存
		if strings.Contains(name, "assets/") {
			w.Header().Set("Cache-Control", "public, max-age=31536000, immutable")
		} else {
			w.Header().Set("Cache-Control", "no-cache")
		}
		w.Header().Set("Content-Type", contentType(name))
		w.Write(b)
	}
}

func contentType(name string) string {
	switch {
	case strings.HasSuffix(name, ".js"):
		return "text/javascript; charset=utf-8"
	case strings.HasSuffix(name, ".css"):
		return "text/css; charset=utf-8"
	case strings.HasSuffix(name, ".svg"):
		return "image/svg+xml"
	case strings.HasSuffix(name, ".webmanifest"):
		return "application/manifest+json"
	case strings.HasSuffix(name, ".json"):
		return "application/json; charset=utf-8"
	case strings.HasSuffix(name, ".html"):
		return "text/html; charset=utf-8"
	case strings.HasSuffix(name, ".png"):
		return "image/png"
	case strings.HasSuffix(name, ".ico"):
		return "image/x-icon"
	default:
		return "application/octet-stream"
	}
}

// handleInfo 返回 exe 基本信息（需要令牌）。
func (s *Server) handleInfo(w http.ResponseWriter, r *http.Request) {
	if !s.tokenOK(tokenFromRequest(r)) {
		writeJSON(w, http.StatusUnauthorized, map[string]string{"error": "令牌无效"})
		return
	}
	st, detail := s.tel.State()
	writeJSON(w, http.StatusOK, map[string]any{
		"version":     s.version,
		"gameVersion": config.GameVersion(s.cfg.GameDir),
		"state":       st.String(),
		"detail":      detail,
		"clients":     s.hub.Count(),
		"listen":      s.cfg.Listen,
	})
}

// handleInject 读写用户注入的 CSS / JS，让不同浏览器拿到同一份配置。
func (s *Server) handleInject(w http.ResponseWriter, r *http.Request) {
	if !s.tokenOK(tokenFromRequest(r)) {
		writeJSON(w, http.StatusUnauthorized, map[string]string{"error": "令牌无效"})
		return
	}

	switch r.Method {
	case http.MethodGet:
		writeJSON(w, http.StatusOK, s.cfg.Inject)
	case http.MethodPost:
		var in config.Inject
		if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 1<<20)).Decode(&in); err != nil {
			writeJSON(w, http.StatusBadRequest, map[string]string{"error": "请求体无法解析"})
			return
		}
		s.cfg.Inject = in
		if err := s.cfg.Save(); err != nil {
			writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "保存失败"})
			return
		}
		s.logf("已保存注入内容（CSS %d 字符，JS %d 字符）", len(in.CSS), len(in.JS))
		writeJSON(w, http.StatusOK, map[string]bool{"ok": true})
	default:
		w.WriteHeader(http.StatusMethodNotAllowed)
	}
}

// handleAction 通过 HTTP 触发动作（WebSocket 之外的备用通道）。
func (s *Server) handleAction(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		w.WriteHeader(http.StatusMethodNotAllowed)
		return
	}
	if !s.tokenOK(tokenFromRequest(r)) {
		writeJSON(w, http.StatusUnauthorized, map[string]string{"error": "令牌无效"})
		return
	}

	var in struct {
		Name      string `json:"name"`
		HoldMs    uint32 `json:"hold_ms"`
		Confirmed bool   `json:"confirmed"`
	}
	if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 4096)).Decode(&in); err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "请求体无法解析"})
		return
	}

	status, msg := s.triggerAction(r.Context(), in.Name, in.HoldMs, in.Confirmed)
	writeJSON(w, http.StatusOK, map[string]string{"status": status, "message": msg})
}

// triggerAction 是唯一的动作出口：危险等级校验与限流都在这里强制执行。
// confirmed 由前端在完成二次确认后显式传入；危险动作缺该标记一律拒绝。
func (s *Server) triggerAction(ctx context.Context, name string, holdMs uint32, confirmed bool) (string, string) {
	if err := actions.Check(name, confirmed); err != nil {
		s.logf("拒绝动作 %s：%v", name, err)
		return "NEED_CONFIRM", err.Error()
	}

	if actions.NeedsConfirm(name) {
		s.logf("已确认的危险动作：%s", name)
	}

	// 全局限流：两次触发至少间隔 250ms。
	// 官方说明动作被严格限流，这里主动让步，避免多网页并发把游戏打到 RESOURCE_EXHAUSTED。
	s.actMu.Lock()
	now := time.Now()
	if !s.lastAct.IsZero() && now.Sub(s.lastAct) < 250*time.Millisecond {
		s.actMu.Unlock()
		return "RATE_LIMITED", "操作过快，请稍后再试"
	}
	s.lastAct = now
	s.actMu.Unlock()

	if !s.tel.HasAction(name) {
		return "UNKNOWN_ACTION", "当前游戏版本没有这个动作"
	}

	resp, err := s.tel.Trigger(ctx, name, holdMs)
	if err != nil {
		return "FAILED", err.Error()
	}
	return resp.Status.String(), resp.Message
}

func writeJSON(w http.ResponseWriter, code int, v any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(code)
	_ = json.NewEncoder(w).Encode(v)
}

// LocalIPs 列出本机可用于局域网访问的地址。
func LocalIPs() []string {
	var out []string
	addrs, err := net.InterfaceAddrs()
	if err != nil {
		return out
	}
	for _, a := range addrs {
		ipnet, ok := a.(*net.IPNet)
		if !ok || ipnet.IP.IsLoopback() {
			continue
		}
		if v4 := ipnet.IP.To4(); v4 != nil {
			out = append(out, v4.String())
		}
	}
	return out
}

// FrameMarshaler 把遥测帧序列化成 JSON。
// 零值字段整键缺失（proto3 语义），前端据此区分「无数据」与「0」。
var FrameMarshaler = protojson.MarshalOptions{
	UseProtoNames:   true,
	EmitUnpopulated: false,
}
