// SCPANEL —— 星际公民遥测桥接（非官方）
//
// 连接游戏官方 Telemetry 接口，把实时状态分发给网页，
// 并允许网页触发玩家主动发起的游戏动作。
//
// 本工具只使用官方接口，不修改游戏文件、不读取游戏内存、不自动化玩法。
package main

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net"
	"net/http"
	"os"
	"os/signal"
	"runtime"
	"strconv"
	"strings"
	"sync"
	"sync/atomic"
	"syscall"
	"time"

	"scpanel/internal/config"
	pb "scpanel/internal/pb/sc/game/telemetry/v1"
	"scpanel/internal/server"
	"scpanel/internal/telemetry"
	"scpanel/internal/ui"
	"scpanel/internal/update"
)

// version 由构建时的 -ldflags 注入（-X main.version=x.y.z）。
// 默认值是 dev：本地直接 go build 时显示 dev，一眼能看出不是发布版，
// 不会像写死版本号那样让人误以为「版本没跟着发布更新」。
// 用 scripts/build.sh 构建会自动取最近的 git 标签。
var version = "dev"

// repo 是用于检查更新的 GitHub 仓库。
const repo = "mask47631/SCPANEL"

// telemetryAddr 是游戏客户端的遥测服务地址（官方固定端口）。
const telemetryAddr = "127.0.0.1:2942"

func main() {
	cfg, err := config.Load()
	if err != nil {
		fmt.Fprintln(os.Stderr, "读取配置失败:", err)
		os.Exit(1)
	}

	app := &app{
		cfg:  cfg,
		logs: make([]string, 0, 256),
	}

	// ---- 遥测客户端 ----
	app.tel = telemetry.New(telemetryAddr)

	// 口令优先用配置里的，否则从游戏 profile 自动读取
	pass := cfg.Passphrase
	if pass == "" {
		pass = config.ReadPassphrase(cfg.GameDir)
		if pass != "" {
			app.logf("已从游戏配置读取遥测口令")
		} else {
			app.logf("未找到遥测口令。请在游戏内开启 Game Telemetry 后重启本程序，或在下方填入口令。")
		}
	}
	app.tel.SetPassphrase(pass)

	// ---- 服务 ----
	app.srv = server.New(cfg, app.tel, version)
	app.srv.OnLog = app.logf

	app.tel.OnFrame = app.onFrame
	app.tel.OnState = app.onState
	app.tel.OnActions = app.onActions

	// 初始握手消息
	app.refreshHello()

	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()

	var wg sync.WaitGroup

	wg.Add(1)
	go func() {
		defer wg.Done()
		app.tel.Run(ctx)
	}()

	// ---- HTTP ----
	mux := app.srv.Handler()
	httpSrv := &http.Server{
		Addr:              cfg.Listen,
		Handler:           mux,
		ReadHeaderTimeout: 10 * time.Second,
	}

	// 端口被占用时自动顺延，不弹模态框。
	// 模态框会阻塞调用线程，弹窗被其他窗口挡住时看起来就是「未响应」——
	// 这类问题之前已经修过一次（检查更新按钮），不该重新引入。
	ln, actual := listenWithFallback(cfg.Listen, app.logf)
	if ln == nil {
		app.logf("连续尝试多个端口都失败，程序退出")
		fmt.Fprintln(os.Stderr, "启动失败：无法监听 "+cfg.Listen)
		os.Exit(1)
	}
	cfg.Listen = actual
	app.logf("监听 %s", actual)

	wg.Add(1)
	go func() {
		defer wg.Done()
		if err := httpSrv.Serve(ln); err != nil && err != http.ErrServerClosed {
			app.logf("HTTP 服务出错: %v", err)
		}
	}()

	// ---- 更新检查 ----
	app.refreshCache()
	wg.Add(1)
	go func() {
		defer wg.Done()
		t := time.NewTicker(30 * time.Second)
		defer t.Stop()
		for {
			select {
			case <-ctx.Done():
				return
			case <-t.C:
				app.refreshCache()
			}
		}
	}()

	if cfg.CheckUpdate {
		go app.checkUpdate(ctx, false)
	}

	startWatchdog()
	ui.Beat = func() { lastUIBeat.Store(time.Now().UnixNano()) }

	// ---- 界面（阻塞到窗口关闭）----
	go func() {
		sig := make(chan os.Signal, 1)
		signal.Notify(sig, os.Interrupt, syscall.SIGTERM)
		<-sig
		app.shutdown(httpSrv, cancel)
	}()

	app.logf("SCPANEL v%s 已启动", version)
	app.logf("访问令牌: %s", cfg.Token)
	_, port := server.SplitHostPort(cfg.Listen)
	for _, ip := range server.LocalIPs() {
		app.logf("局域网访问: http://%s:%s", ip, port)
	}

	ui.Run(app) // 阻塞

	app.shutdown(httpSrv, cancel)
	wg.Wait()
}

type app struct {
	cfg *config.Config
	tel *telemetry.Client
	srv *server.Server

	mu   sync.Mutex
	logs []string

	// 界面每 500ms 读一次状态快照。
	// 读游戏版本要读文件、列局域网地址要枚举网卡，这两件事绝不能放在界面线程上——
	// 游戏高负载时一次文件读取就能把窗口卡成「未响应」。
	// 所以由后台协程定期刷新，界面只读缓存。
	cacheMu     sync.RWMutex
	gameVersion string
	lanIPs      []string

	// 排查提示只在首次进入不可用状态时打印一次，避免刷屏
	hintShown bool
}

// ---- 看门狗 ----
// 界面线程每 1 秒调一次 refresh()，会更新 lastUIBeat。
// 若超过 uiStallLimit 没有任何更新，说明界面线程卡住了，
// 这时把所有协程栈 dump 到 scpanel-hang.log，下次复现时能直接看到卡在哪。
var lastUIBeat atomic.Int64

const uiStallLimit = 5 * time.Second

func startWatchdog() {
	lastUIBeat.Store(time.Now().UnixNano())
	go func() {
		for {
			time.Sleep(2 * time.Second)
			last := time.Unix(0, lastUIBeat.Load())
			if time.Since(last) < uiStallLimit {
				continue
			}
			// 只 dump 一次，避免刷爆磁盘
			dumpStacks()
			// 记下后把心跳推后，避免重复 dump
			lastUIBeat.Store(time.Now().UnixNano())
		}
	}()
}

func dumpStacks() {
	buf := make([]byte, 1<<20)
	n := runtime.Stack(buf, true)
	f, err := os.Create("scpanel-hang.log")
	if err != nil {
		return
	}
	defer f.Close()
	fmt.Fprintf(f, "=== 界面线程卡住，dump 于 %s ===\n\n", time.Now().Format("2006-01-02 15:04:05"))
	f.Write(buf[:n])
}

// refreshCache 刷新昂贵的状态。首次立即执行，之后每 30 秒一次。
func (a *app) refreshCache() {
	gv := config.GameVersion(a.cfg.GameDir)
	ips := server.LocalIPs()

	a.cacheMu.Lock()
	a.gameVersion = gv
	a.lanIPs = ips
	a.cacheMu.Unlock()
}

func (a *app) cached() (string, []string) {
	a.cacheMu.RLock()
	defer a.cacheMu.RUnlock()
	return a.gameVersion, a.lanIPs
}

// logf 记录一行日志，界面会显示。
func (a *app) logf(format string, args ...any) {
	msg := fmt.Sprintf(format, args...)
	line := time.Now().Format("15:04:05") + "  " + msg

	a.mu.Lock()
	a.logs = append(a.logs, line)
	if len(a.logs) > 500 {
		a.logs = a.logs[len(a.logs)-500:]
	}
	a.mu.Unlock()

	// 不写 stdout：GUI 子系统下它可能是无效句柄，也可能是没人读的管道，
	// 管道写满时 fmt.Println 会永久阻塞，把调用它的线程卡死。
	// 日志已经有界面面板和 WebSocket 广播两个出口。
	if a.srv != nil && a.srv.Hub() != nil {
		a.srv.Hub().BroadcastMessage(map[string]any{"type": "log", "message": msg})
	}
}

// Logs 返回日志快照。
func (a *app) Logs() []string {
	a.mu.Lock()
	defer a.mu.Unlock()
	out := make([]string, len(a.logs))
	copy(out, a.logs)
	return out
}

func (a *app) shutdown(httpSrv *http.Server, cancel context.CancelFunc) {
	cancel()
	a.tel.Close()
	sctx, scancel := context.WithTimeout(context.Background(), 3*time.Second)
	defer scancel()
	_ = httpSrv.Shutdown(sctx)
}

// refreshHello 把动作清单与黑名单推给所有网页。
func (a *app) refreshHello() {
	acts := a.tel.Actions()
	list := make([]any, 0, len(acts))
	for _, x := range acts {
		list = append(list, map[string]any{
			"action_name": x.Name,
			"category":    x.Category,
			"holdable":    x.Holdable,
		})
	}
	a.srv.Hub().SetHello(a.srv.HelloMessage(list, config.GameVersion(a.cfg.GameDir)))
}

// onFrame 把一帧序列化成 JSON 后广播给所有网页。
func (a *app) onFrame(frame *pb.TelemetryStreamResponse) {
	b, err := server.FrameMarshaler.Marshal(frame)
	if err != nil {
		return
	}
	// 包成 {"type":"frame","data":{...}}
	out := make([]byte, 0, len(b)+24)
	out = append(out, `{"type":"frame","data":`...)
	out = append(out, b...)
	out = append(out, '}')
	a.srv.Hub().Broadcast(out)
}

func (a *app) onState(st telemetry.State, detail string) {
	a.logf("遥测状态: %s %s", st.String(), detail)
	if st == telemetry.StateUnavailable && !a.hintShown {
		a.hintShown = true
		a.logf("提示：请确认游戏已启动，且已在 Options → Comms 中开启 Game Telemetry")
	}
	a.srv.Hub().BroadcastMessage(map[string]any{
		"type":    "state",
		"state":   st.String(),
		"message": detail,
	})
}

func (a *app) onActions(as []telemetry.Action) {
	a.logf("已获取动作清单：%d 个", len(as))
	a.refreshHello()
}

// checkUpdate 通过 GitHub Releases 检查更新。
// 只提示，不擅自下载安装——下载与替换由用户决定。
func (a *app) checkUpdate(ctx context.Context, manual bool) {
	rel, err := update.Latest(ctx, repo)
	if err != nil {
		if manual {
			a.logf("检查更新失败: %v", err)
		}
		return
	}
	if rel == nil {
		if manual {
			a.logf("仓库还没有任何发布")
		}
		return
	}
	if update.Compare(version, rel.TagName) > 0 {
		a.logf("发现新版本 %s（当前 %s）", rel.TagName, version)
		ui.NotifyUpdate(a, rel)
		return
	}
	if manual {
		a.logf("已是最新版本（%s）", version)
	}
}

// RequestUpdateCheck 异步检查更新（界面按钮触发）。
// 不阻塞界面线程：检查要走网络，可能很慢。
func (a *app) RequestUpdateCheck() {
	a.logf("正在检查更新…")
	go a.checkUpdate(context.Background(), true)
}

// ReloadPassphrase 从游戏配置重新读取口令并应用。
func (a *app) ReloadPassphrase(p string) {
	if strings.TrimSpace(p) == "" {
		return
	}
	a.cfg.Passphrase = p
	_ = a.cfg.Save()
	a.tel.SetPassphrase(p)
	a.logf("已更新遥测口令")
}

// SetGameDir 设置游戏安装目录。
// 目录有效（能找到 build_manifest.id）才落盘，并立即刷新版本缓存与口令。
func (a *app) SetGameDir(dir string) {
	dir = strings.TrimSpace(dir)
	if dir == "" {
		a.logf("游戏目录不能为空")
		return
	}
	v := config.GameVersion(dir)
	if v == "" {
		a.logf("未在 %s 下找到游戏（需要包含 LIVE/build_manifest.id）", dir)
		return
	}

	a.cfg.GameDir = dir
	_ = a.cfg.Save()
	a.logf("游戏目录已设为 %s（版本 %s）", dir, v)

	// 目录变了，口令要重新从新目录的 profile 里读
	if pass := config.ReadPassphrase(dir); pass != "" {
		a.tel.SetPassphrase(pass)
		a.logf("已从新目录读取遥测口令")
	} else {
		a.logf("新目录下未找到遥测口令，请在游戏内开启 Game Telemetry 后重试")
	}

	a.refreshCache()
	a.refreshHello()
}

// SetListen 修改监听地址（需重启服务才生效，这里只落盘并提示）。
func (a *app) SetListen(addr string) {
	a.cfg.Listen = addr
	_ = a.cfg.Save()
	a.logf("监听地址已保存为 %s，重启程序后生效", addr)
}

// Info 返回界面要展示的状态快照。
// 这里只读缓存与内存状态，不做任何文件或网络 I/O。
func (a *app) Info() map[string]string {
	st, detail := a.tel.State()
	host, port := server.SplitHostPort(a.cfg.Listen)
	gameVersion, ips := a.cached()

	lan := ""
	if len(ips) > 0 {
		lan = ips[0]
	}
	return map[string]string{
		"version":     version,
		"listen":      a.cfg.Listen,
		"port":        port,
		"host":        host,
		"lan":         lan,
		"token":       a.cfg.Token,
		"gameDir":     a.cfg.GameDir,
		"gameVersion": gameVersion,
		"state":       st.String(),
		"detail":      detail,
		"clients":     fmt.Sprintf("%d", a.srv.Hub().Count()),
	}
}

// listenWithFallback 绑定监听端口；被占用时顺延到下一个端口重试。
// 返回实际监听的地址与监听器；全部失败返回 nil。
func listenWithFallback(addr string, logf func(string, ...any)) (net.Listener, string) {
	host, port := server.SplitHostPort(addr)
	p, err := strconv.Atoi(port)
	if err != nil {
		ln, e := net.Listen("tcp", addr)
		if e != nil {
			logf("无法监听 %s：%v", addr, e)
			return nil, ""
		}
		return ln, addr
	}

	// 最多顺延 20 个端口
	for i := 0; i <= 20; i++ {
		try := net.JoinHostPort(host, strconv.Itoa(p+i))
		ln, e := net.Listen("tcp", try)
		if e == nil {
			if i > 0 {
				logf("端口 %d 被占用（可能有另一个 SCPANEL 在运行），已改用 %d", p, p+i)
			}
			return ln, try
		}
		if !isAddrInUse(e) {
			logf("无法监听 %s：%v", try, e)
			return nil, ""
		}
	}
	logf("端口 %d–%d 都被占用", p, p+20)
	return nil, ""
}

// isAddrInUse 判断错误是否为「端口已被占用」。
func isAddrInUse(err error) bool {
	var se syscall.Errno
	if errors.As(err, &se) {
		const wsaeAddrInUse = 10048
		return se == wsaeAddrInUse
	}
	return strings.Contains(err.Error(), "Only one usage of each socket address")
}

// MarshalFrame 供测试用：确认帧能被正确序列化。
func MarshalFrame(v any) ([]byte, error) { return json.Marshal(v) }
