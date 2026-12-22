package telemetry

import (
	"context"
	"strings"
	"sync"
	"time"

	"google.golang.org/grpc"
	"google.golang.org/grpc/codes"
	"google.golang.org/grpc/credentials/insecure"
	"google.golang.org/grpc/metadata"
	"google.golang.org/grpc/status"

	pb "scpanel/internal/pb/sc/game/telemetry/v1"
)

// State 是与游戏遥测服务的连接状态。
type State int

const (
	StateDisconnected State = iota
	StateConnecting
	StateConnected
	StateAuthFailed    // 口令错或缺失
	StateNoPassphrase  // 游戏还没生成口令
	StateUnavailable   // 游戏没开遥测，或端口不通
)

func (s State) String() string {
	switch s {
	case StateConnecting:
		return "connecting"
	case StateConnected:
		return "connected"
	case StateAuthFailed:
		return "auth_failed"
	case StateNoPassphrase:
		return "no_passphrase"
	case StateUnavailable:
		return "unavailable"
	default:
		return "disconnected"
	}
}

// Action 是可触发的游戏动作。
type Action struct {
	Name     string `json:"action_name"`
	Category string `json:"category"`
	Holdable bool   `json:"holdable"`
}

// Client 维持一条到游戏的 gRPC 流，并对外提供动作触发。
type Client struct {
	addr string

	mu       sync.RWMutex
	pass     string
	state    State
	detail   string
	actions  []Action
	conn     *grpc.ClientConn
	cli      pb.GameTelemetryServiceClient
	runToken int

	// OnFrame 每收到一帧调用一次。
	OnFrame func(*pb.TelemetryStreamResponse)
	// OnState 连接状态变化时调用。
	OnState func(State, string)
	// OnActions 动作清单更新时调用。
	OnActions func([]Action)

	// ReconnectDelay 首次重连等待时间，逐次退避到最大 15 秒。
	ReconnectDelay time.Duration
}

// New 创建客户端。addr 形如 "127.0.0.1:2942"。
func New(addr string) *Client {
	return &Client{
		addr:           addr,
		state:          StateDisconnected,
		ReconnectDelay: time.Second,
	}
}

// SetPassphrase 更新口令并触发重连（口令可能在游戏内被重新生成）。
func (c *Client) SetPassphrase(p string) {
	c.mu.Lock()
	changed := c.pass != p
	c.pass = p
	c.mu.Unlock()
	if changed {
		c.restart()
	}
}

func (c *Client) passphrase() string {
	c.mu.RLock()
	defer c.mu.RUnlock()
	return c.pass
}

func (c *Client) setState(s State, detail string) {
	c.mu.Lock()
	c.state = s
	c.detail = detail
	c.mu.Unlock()
	if c.OnState != nil {
		c.OnState(s, detail)
	}
}

func (c *Client) setActions(as []Action) {
	c.mu.Lock()
	c.actions = as
	c.mu.Unlock()
	if c.OnActions != nil {
		c.OnActions(as)
	}
}

// State 返回当前状态与说明。
func (c *Client) State() (State, string) {
	c.mu.RLock()
	defer c.mu.RUnlock()
	return c.state, c.detail
}

// Actions 返回当前动作清单。
func (c *Client) Actions() []Action {
	c.mu.RLock()
	defer c.mu.RUnlock()
	out := make([]Action, len(c.actions))
	copy(out, c.actions)
	return out
}

// HasAction 判断动作是否存在于运行时清单。
func (c *Client) HasAction(name string) bool {
	c.mu.RLock()
	defer c.mu.RUnlock()
	for _, a := range c.actions {
		if a.Name == name {
			return true
		}
	}
	return false
}

// Run 阻塞运行：连接 → 拉动作清单 → 持续读流；出错就退避重连，直到 ctx 取消。
func (c *Client) Run(ctx context.Context) {
	delay := c.ReconnectDelay
	if delay <= 0 {
		delay = time.Second
	}

	for {
		if ctx.Err() != nil {
			return
		}

		err := c.runOnce(ctx)
		if ctx.Err() != nil {
			return
		}

		// 口令错时重连没有意义，等用户换口令
		if err == errAuth {
			c.setState(StateAuthFailed, "口令错误或已失效，请在游戏内重新复制口令")
			select {
			case <-ctx.Done():
				return
			case <-time.After(5 * time.Second):
			}
			continue
		}
		if err == errNoPassphrase {
			c.setState(StateNoPassphrase, "游戏尚未生成口令，请先在游戏内开启遥测")
			select {
			case <-ctx.Done():
				return
			case <-time.After(5 * time.Second):
			}
			continue
		}

		c.setState(StateUnavailable, "无法连接游戏遥测服务（确认游戏已启动且已开启 Game Telemetry）")

		select {
		case <-ctx.Done():
			return
		case <-time.After(delay):
		}
		if delay < 15*time.Second {
			delay = time.Duration(float64(delay) * 1.6)
			if delay > 15*time.Second {
				delay = 15 * time.Second
			}
		}
	}
}

var (
	errAuth         = statusErr("auth")
	errNoPassphrase = statusErr("no passphrase")
)

type statusErr string

func (e statusErr) Error() string { return string(e) }

func (c *Client) runOnce(ctx context.Context) error {
	pass := c.passphrase()
	if strings.TrimSpace(pass) == "" {
		return errNoPassphrase
	}

	c.setState(StateConnecting, "")

	conn, err := grpc.NewClient(c.addr, grpc.WithTransportCredentials(insecure.NewCredentials()))
	if err != nil {
		return err
	}
	defer conn.Close()

	c.mu.Lock()
	c.conn = conn
	c.cli = pb.NewGameTelemetryServiceClient(conn)
	cli := c.cli
	c.mu.Unlock()

	// 每次调用都要带口令；Bearer 大小写敏感
	withAuth := func(cctx context.Context) context.Context {
		return metadata.AppendToOutgoingContext(cctx, "authorization", "Bearer "+pass)
	}

	// 先拉动作清单：成功说明鉴权通过
	lctx, lcancel := context.WithTimeout(ctx, 8*time.Second)
	list, err := cli.ListTriggerableActions(withAuth(lctx), &pb.ListTriggerableActionsRequest{})
	lcancel()
	if err != nil {
		return classify(err)
	}

	acts := make([]Action, 0, len(list.Actions))
	for _, a := range list.Actions {
		acts = append(acts, Action{
			Name:     a.ActionName,
			Category: a.Category,
			Holdable: a.Holdable,
		})
	}
	c.setActions(acts)

	// 开流
	stream, err := cli.TelemetryStream(withAuth(ctx), &pb.TelemetryStreamRequest{})
	if err != nil {
		return classify(err)
	}

	c.setState(StateConnected, "")

	for {
		frame, err := stream.Recv()
		if err != nil {
			return classify(err)
		}
		if c.OnFrame != nil {
			c.OnFrame(frame)
		}
	}
}

// classify 把 gRPC 错误归类，口令相关错误单独处理。
func classify(err error) error {
	st, ok := status.FromError(err)
	if !ok {
		return err
	}
	switch st.Code() {
	case codes.Unauthenticated:
		return errAuth
	case codes.Unavailable:
		// 游戏还没生成口令时也返回 UNAVAILABLE，靠消息区分
		if strings.Contains(strings.ToLower(st.Message()), "passphrase") {
			return errNoPassphrase
		}
		return err
	case codes.ResourceExhausted:
		return err
	default:
		return err
	}
}

// restart 关闭当前连接，让 Run 循环重连。
func (c *Client) restart() {
	c.mu.Lock()
	conn := c.conn
	c.conn = nil
	c.cli = nil
	c.mu.Unlock()
	if conn != nil {
		conn.Close()
	}
}

// Trigger 触发一个游戏动作。
//
// 语义：一次调用 = 一次玩家发起的动作。
// 这里不做任何循环、重试或定时逻辑——官方要求动作由玩家操作触发。
func (c *Client) Trigger(ctx context.Context, name string, holdMs uint32) (*pb.TriggerGameActionResponse, error) {
	c.mu.RLock()
	cli := c.cli
	c.mu.RUnlock()

	if cli == nil {
		return nil, statusErr("未连接到游戏")
	}

	req := &pb.TriggerGameActionRequest{ActionName: name}
	if holdMs > 0 {
		// 游戏端上限 10 秒
		if holdMs > 10000 {
			holdMs = 10000
		}
		req.HoldMs = &holdMs
	}

	tctx, cancel := context.WithTimeout(ctx, 6*time.Second)
	defer cancel()
	tctx = metadata.AppendToOutgoingContext(tctx, "authorization", "Bearer "+c.passphrase())

	return cli.TriggerGameAction(tctx, req)
}

// Close 主动关闭连接。
func (c *Client) Close() {
	c.restart()
	c.setState(StateDisconnected, "")
}
