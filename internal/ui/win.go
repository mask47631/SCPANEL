//go:build windows

// Package ui 是 SCPANEL 的原生小窗口。
//
// 只负责三件事：展示对外 IP / 端口与访问令牌、基础设置（遥测口令）、运行日志。
// 面板本体是网页，这里不重复实现任何遥测展示。
package ui

import (
	"fmt"
	"os/exec"
	"runtime"
	"strings"
	"sync"
	"syscall"
	"time"
	"unsafe"

	"golang.org/x/sys/windows"

	"scpanel/internal/update"
)

// App 是界面需要从主程序拿到的能力。
type App interface {
	Info() map[string]string
	Logs() []string
	ReloadPassphrase(string)
	SetGameDir(string)
	SetListen(string)
	RequestUpdateCheck()
}

var (
	user32   = windows.NewLazySystemDLL("user32.dll")
	gdi32    = windows.NewLazySystemDLL("gdi32.dll")
	kernel32 = windows.NewLazySystemDLL("kernel32.dll")

	pRegisterClassEx  = user32.NewProc("RegisterClassExW")
	pLoadImage        = user32.NewProc("LoadImageW")
	pCreateWindowEx   = user32.NewProc("CreateWindowExW")
	pDefWindowProc    = user32.NewProc("DefWindowProcW")
	pShowWindow       = user32.NewProc("ShowWindow")
	pUpdateWindow     = user32.NewProc("UpdateWindow")
	pGetMessage       = user32.NewProc("GetMessageW")
	pTranslateMsg     = user32.NewProc("TranslateMessage")
	pDispatchMsg      = user32.NewProc("DispatchMessageW")
	pSendMessage      = user32.NewProc("SendMessageW")
	pPostQuitMessage  = user32.NewProc("PostQuitMessage")
	pSetTimer         = user32.NewProc("SetTimer")
	pPostMessage      = user32.NewProc("PostMessageW")
	pMessageBox       = user32.NewProc("MessageBoxW")
	pGetWindowText    = user32.NewProc("GetWindowTextW")
	pFillRect         = user32.NewProc("FillRect")
	pFrameRect        = user32.NewProc("FrameRect")
	pDrawText         = user32.NewProc("DrawTextW")
	pSetBkMode        = gdi32.NewProc("SetBkMode")
	pSetTextColor     = gdi32.NewProc("SetTextColor")
	pSetBkColor       = gdi32.NewProc("SetBkColor")
	pCreateSolidBrush = gdi32.NewProc("CreateSolidBrush")
	pCreatePen        = gdi32.NewProc("CreatePen")
	pSelectObject     = gdi32.NewProc("SelectObject")
	pDeleteObject     = gdi32.NewProc("DeleteObject")
	pCreateFont       = gdi32.NewProc("CreateFontW")

	pDwmSetWindowAttribute = windows.NewLazySystemDLL("dwmapi.dll").NewProc("DwmSetWindowAttribute")

	pGetModuleHandle = kernel32.NewProc("GetModuleHandleW")
	// SetWindowTheme 在 uxtheme.dll，不在 user32.dll
	pSetWindowTheme = windows.NewLazySystemDLL("uxtheme.dll").NewProc("SetWindowTheme")

	shell32              = windows.NewLazySystemDLL("shell32.dll")
	pSHBrowseForFolder   = shell32.NewProc("SHBrowseForFolderW")
	pSHGetPathFromIDList = shell32.NewProc("SHGetPathFromIDListW")

	ole32          = windows.NewLazySystemDLL("ole32.dll")
	pCoTaskMemFree = ole32.NewProc("CoTaskMemFree")
)

const (
	wsOverlapped   = 0x00CF0000
	wsVisible      = 0x10000000
	wsChild        = 0x40000000
	wsTabStop      = 0x00010000
	wsBorder       = 0x00800000
	wsVScroll      = 0x00200000
	wsExClientEdge = 0x00000200

	esMultiline   = 0x0004
	esReadOnly    = 0x0800
	esAutoVScroll = 0x0040
	esPassword    = 0x0020

	ssLeft = 0x00000000

	bsPushButton = 0x00000000
	// 自绘按钮：启用视觉样式后 BUTTON 会忽略 WM_CTLCOLORBTN，
	// 只有自绘才能让按钮跟窗口一样是黑底白字。
	bsOwnerDraw = 0x0000000B

	odsSelected = 0x0001

	dtCenter     = 0x00000001
	dtVCenter    = 0x00000004
	dtSingleLine = 0x00000020

	transparent = 1

	wmDestroy        = 0x0002
	wmCommand        = 0x0111
	wmTimer          = 0x0113
	wmSetFont        = 0x0030
	wmDrawItem       = 0x002B
	wmCtlColorStatic = 0x0138
	wmCtlColorEdit   = 0x0133
	wmCtlColorBtn    = 0x0135

	swShow = 5

	cwUseDefault = 0x80000000

	mbOK       = 0x00000000
	mbYesNo    = 0x00000004
	mbIconInfo = 0x00000040
	mbIconWarn = 0x00000030

	idYes = 6
)

const (
	idInfo     = 1001
	idPass     = 1002
	idApply    = 1003
	idLog      = 1004
	idOpen     = 1005
	idUpdate   = 1006
	idToken    = 1007
	idLabel    = 1008
	idDownload = 1009

	idGameDir    = 1010
	idGameApply  = 1011
	idGameBrowse = 1012

	idTimer = 1
)

// browseInfo 对应 SHBrowseForFolder 的 BROWSEINFOW。
type browseInfo struct {
	hwndOwner      uintptr
	pidlRoot       uintptr
	pszDisplayName *uint16
	lpszTitle      *uint16
	ulFlags        uint32
	lpfn           uintptr
	lParam         uintptr
	iImage         int32
}

const (
	bifReturnOnlyFSDirs = 0x00000001
	bifNewDialogStyle   = 0x00000040
)

type wndClassEx struct {
	cbSize        uint32
	style         uint32
	lpfnWndProc   uintptr
	cbClsExtra    int32
	cbWndExtra    int32
	hInstance     uintptr
	hIcon         uintptr
	hCursor       uintptr
	hbrBackground uintptr
	lpszMenuName  *uint16
	lpszClassName *uint16
	hIconSm       uintptr
}

type point struct{ x, y int32 }

type rect struct {
	left, top, right, bottom int32
}

// drawItemStruct 对应 Win32 DRAWITEMSTRUCT
type drawItemStruct struct {
	ctlType    uint32
	ctlID      uint32
	itemID     uint32
	itemAction uint32
	itemState  uint32
	hwndItem   uintptr
	hdc        uintptr
	rcItem     rect
	itemData   uintptr
}

type msg struct {
	hwnd    uintptr
	message uint32
	wParam  uintptr
	lParam  uintptr
	time    uint32
	pt      point
}

var (
	mainApp        App
	mainHwnd       uintptr
	ctrlInfo       uintptr
	ctrlPass       uintptr
	ctrlLog        uintptr
	ctrlToken      uintptr
	ctrlApply      uintptr
	ctrlOpen       uintptr
	ctrlUpdate     uintptr
	ctrlDownload   uintptr
	ctrlLabel      uintptr
	ctrlGameDir    uintptr
	ctrlGameApply  uintptr
	ctrlGameBrowse uintptr

	bgBrush   uintptr
	hFont     uintptr
	hFontMono uintptr

	// 已下发到各控件的文本，避免定时刷新时重复 setText。
	// 重复 setText 会清掉用户的选区——令牌框要靠选中才能复制。
	lastText = map[uintptr]string{}

	// 待展示的更新提示（来自后台协程，UI 线程在定时器里取）
	updMu      sync.Mutex
	updPending *update.Release
	pendingURL string
	updLabel   string

	lastLogLen int
)

// NotifyUpdate 记录一个待提示的更新，由 UI 线程弹出。
// 不能直接弹窗：调用方在后台协程里，Win32 要求 UI 操作在窗口线程。
func NotifyUpdate(a App, rel *update.Release) {
	updMu.Lock()
	updPending = rel
	updMu.Unlock()
}

func u16(s string) *uint16 { return windows.StringToUTF16Ptr(s) }

// Run 创建窗口并进入消息循环，阻塞到窗口关闭。
func Run(a App) {
	mainApp = a

	// 必须把当前协程钉在一个 OS 线程上。
	//
	// Win32 窗口属于**创建它的 OS 线程**，消息也投递到那个线程的队列。
	// Go 的协程会在 OS 线程之间迁移——一旦 ui.Run 在创建窗口后被调度到
	// 别的线程，PostMessage 仍投给原线程，而 GetMessage 在新线程上取，
	// 于是永远取不到消息，窗口就「未响应」了。
	//
	// 这解释了之前反复出现的卡死：有时正常、有时卡死，取决于调度。
	// 也解释了为什么改用 PostMessage 没用——根因不在投递方式。
	runtime.LockOSThread()
	defer runtime.UnlockOSThread()

	hInst, _, _ := pGetModuleHandle.Call(0)

	// 纯黑背景，与面板视觉一致
	bgBrush, _, _ = pCreateSolidBrush.Call(0x00000000)

	hFont, _, _ = pCreateFont.Call(
		0, 0, 0, 0, 400, 0, 0, 0,
		1, 0, 0, 5, 0,
		uintptr(unsafe.Pointer(u16("Segoe UI"))),
	)
	hFontMono, _, _ = pCreateFont.Call(
		0, 0, 0, 0, 400, 0, 0, 0,
		1, 0, 0, 5, 0,
		uintptr(unsafe.Pointer(u16("Consolas"))),
	)

	className := u16("SCPANELMainWnd")
	wc := wndClassEx{
		style:         0x0003, // CS_HREDRAW | CS_VREDRAW
		lpfnWndProc:   windows.NewCallback(wndProc),
		hInstance:     hInst,
		hIcon:         appIcon(hInst, 32),
		hIconSm:       appIcon(hInst, 16),
		hbrBackground: bgBrush,
		lpszClassName: className,
	}
	wc.cbSize = uint32(unsafe.Sizeof(wc))

	if ret, _, _ := pRegisterClassEx.Call(uintptr(unsafe.Pointer(&wc))); ret == 0 {
		return
	}

	hwnd, _, _ := pCreateWindowEx.Call(
		0,
		uintptr(unsafe.Pointer(className)),
		uintptr(unsafe.Pointer(u16("SCPANEL"))),
		wsOverlapped,
		cwUseDefault, cwUseDefault, 780, 740,
		0, 0, hInst, 0,
	)
	if hwnd == 0 {
		return
	}
	mainHwnd = hwnd

	// 深色标题栏，和黑色窗口保持一致
	setDarkTitleBar(hwnd)

	buildControls(hInst)

	// 调用两次：Windows 会让进程的**首次** ShowWindow 忽略传入值，
	// 改用启动信息（STARTUPINFO.wShowWindow）。从某些工具里启动时那里是
	// SW_HIDE，窗口就创建了但不可见——用户只会觉得「exe 没反应」。
	// 第二次调用才真正按传入值生效，窗口不依赖启动方式。
	pShowWindow.Call(hwnd, swShow)
	pShowWindow.Call(hwnd, swShow)
	pUpdateWindow.Call(hwnd)

	// 不用 SetTimer：实测出现过界面线程空闲在 GetMessage、但 WM_TIMER 不再触发的情况
	// （定时器失效而消息循环本身正常），表现为窗口「未响应」。
	// 改由协程 PostMessage 驱动——异步投递，消息循环活着就一定会处理，不依赖定时器语义。
	go func() {
		t := time.NewTicker(time.Second)
		defer t.Stop()
		for range t.C {
			pPostMessage.Call(hwnd, wmTimer, idTimer, 0)
		}
	}()

	// 启动后立刻检查一次更新
	go func() { /* 主程序已负责；这里仅占位避免误用 */ }()

	var m msg
	for {
		ret, _, _ := pGetMessage.Call(uintptr(unsafe.Pointer(&m)), 0, 0, 0)
		if int32(ret) <= 0 {
			break
		}
		pTranslateMsg.Call(uintptr(unsafe.Pointer(&m)))
		pDispatchMsg.Call(uintptr(unsafe.Pointer(&m)))
	}
}

func buildControls(hInst uintptr) {
	mk := func(cls, text string, style uintptr, x, y, w, h int, id uintptr) uintptr {
		hw, _, _ := pCreateWindowEx.Call(
			0,
			uintptr(unsafe.Pointer(u16(cls))),
			uintptr(unsafe.Pointer(u16(text))),
			style,
			uintptr(x), uintptr(y), uintptr(w), uintptr(h),
			mainHwnd,
			id,
			hInst, 0,
		)
		return hw
	}

	// 只读多行文本：对外地址、状态
	ctrlInfo = mk("STATIC", "", wsChild|wsVisible|ssLeft, 16, 12, 732, 168, idInfo)
	pSendMessage.Call(ctrlInfo, wmSetFont, hFontMono, 1)
	noTheme(ctrlInfo)

	// 令牌：只读但可选中复制
	ctrlTokenLabel := mk("STATIC", "访问令牌（选中后 Ctrl+C 复制）",
		wsChild|wsVisible|ssLeft, 16, 190, 420, 28, idLabel)
	pSendMessage.Call(ctrlTokenLabel, wmSetFont, hFont, 1)
	noTheme(ctrlTokenLabel)

	ctrlToken = mk("EDIT", "", wsChild|wsVisible|wsTabStop|wsBorder|esReadOnly, 16, 224, 732, 30, idToken)
	pSendMessage.Call(ctrlToken, wmSetFont, hFontMono, 1)
	noTheme(ctrlToken)

	// 游戏目录：自动探测不到时手填
	gameLabel := mk("STATIC", "游戏目录（含 LIVE 的那一层，留空则自动探测）",
		wsChild|wsVisible|ssLeft, 16, 268, 580, 28, 0)
	pSendMessage.Call(gameLabel, wmSetFont, hFont, 1)
	noTheme(gameLabel)

	ctrlGameDir = mk("EDIT", "", wsChild|wsVisible|wsTabStop|wsBorder, 16, 302, 470, 30, idGameDir)
	pSendMessage.Call(ctrlGameDir, wmSetFont, hFontMono, 1)
	noTheme(ctrlGameDir)

	ctrlGameBrowse = mk("BUTTON", "浏览", wsChild|wsVisible|wsTabStop|bsOwnerDraw, 494, 302, 106, 30, idGameBrowse)
	ctrlGameApply = mk("BUTTON", "应用目录", wsChild|wsVisible|wsTabStop|bsOwnerDraw, 608, 302, 140, 30, idGameApply)

	// 口令输入
	ctrlLabel = mk("STATIC", "遥测口令（游戏内 Options → Comms）",
		wsChild|wsVisible|ssLeft, 16, 346, 580, 28, 0)
	pSendMessage.Call(ctrlLabel, wmSetFont, hFont, 1)
	noTheme(ctrlLabel)

	ctrlPass = mk("EDIT", "", wsChild|wsVisible|wsTabStop|wsBorder|esPassword, 16, 380, 580, 30, idPass)
	pSendMessage.Call(ctrlPass, wmSetFont, hFontMono, 1)
	noTheme(ctrlPass)

	ctrlApply = mk("BUTTON", "应用口令", wsChild|wsVisible|wsTabStop|bsOwnerDraw, 608, 380, 140, 30, idApply)

	// 日志
	logLabel := mk("STATIC", "运行日志", wsChild|wsVisible|ssLeft, 16, 424, 200, 28, 0)
	pSendMessage.Call(logLabel, wmSetFont, hFont, 1)
	noTheme(logLabel)

	ctrlLog = mk("EDIT", "",
		wsChild|wsVisible|esMultiline|esReadOnly|esAutoVScroll,
		16, 458, 732, 180, idLog)
	pSendMessage.Call(ctrlLog, wmSetFont, hFontMono, 1)
	noTheme(ctrlLog)

	// 底部按钮
	ctrlOpen = mk("BUTTON", "打开面板", wsChild|wsVisible|wsTabStop|bsOwnerDraw, 16, 652, 150, 36, idOpen)
	ctrlUpdate = mk("BUTTON", "检查更新", wsChild|wsVisible|wsTabStop|bsOwnerDraw, 178, 652, 150, 36, idUpdate)

	// 有新版本时才显示；平时隐藏，不占位
	ctrlDownload = mk("BUTTON", "打开下载页", wsChild|wsTabStop|bsOwnerDraw, 340, 652, 170, 36, idDownload)
	showWindow(ctrlDownload, false)

	// 把当前生效的游戏目录填进输入框，方便用户在此基础上改
	if mainApp != nil {
		if d := mainApp.Info()["gameDir"]; d != "" {
			setText(ctrlGameDir, d)
		}
	}

	refresh()
}

// noTheme 让控件退出视觉样式。
// 启用视觉样式的控件会用自己的主题画笔，父窗口返回的 WM_CTLCOLORxxx 画刷会被忽略，
// 结果就是黑底窗口里出现白底控件。退出视觉样式后才会走我们给的黑底白字。
func noTheme(h uintptr) {
	if pSetWindowTheme.Find() != nil {
		return
	}
	empty, _ := windows.UTF16PtrFromString("")
	pSetWindowTheme.Call(h, 0, uintptr(unsafe.Pointer(empty)))
}

// setDarkTitleBar 让窗口标题栏使用深色模式。
// DWMWA_USE_IMMERSIVE_DARK_MODE 在不同 Windows 版本上取值不同，两个都试。
func setDarkTitleBar(hwnd uintptr) {
	for _, attr := range []uintptr{20, 19} {
		v := uint32(1)
		pDwmSetWindowAttribute.Call(hwnd, attr, uintptr(unsafe.Pointer(&v)), 4)
	}
}

// drawButton 自绘按钮：黑底白边白字；按下时反色（白底黑字），
// 与面板的「激活＝白底黑字」视觉规则一致。
func drawButton(hwnd uintptr, dis *drawItemStruct) {
	if dis == nil {
		return
	}

	text := getText(dis.hwndItem)
	pressed := dis.itemState&odsSelected != 0

	// 背景
	brush := bgBrush
	if pressed {
		brush, _, _ = pCreateSolidBrush.Call(0x00FFFFFF)
		defer pDeleteObject.Call(brush)
	}
	pFillRect.Call(dis.hdc, uintptr(unsafe.Pointer(&dis.rcItem)), brush)

	// 描边
	pen, _, _ := pCreatePen.Call(0, 1, 0x00FFFFFF) // PS_SOLID, 1px, 白色
	oldPen, _, _ := pSelectObject.Call(dis.hdc, pen)
	pFrameRect.Call(dis.hdc, uintptr(unsafe.Pointer(&dis.rcItem)), pen)
	pSelectObject.Call(dis.hdc, oldPen)
	pDeleteObject.Call(pen)

	// 文字
	pSetBkMode.Call(dis.hdc, transparent)
	if pressed {
		pSetTextColor.Call(dis.hdc, 0x00000000)
	} else {
		pSetTextColor.Call(dis.hdc, 0x00FFFFFF)
	}
	oldFont, _, _ := pSelectObject.Call(dis.hdc, hFont)
	r := dis.rcItem
	pDrawText.Call(
		dis.hdc,
		uintptr(unsafe.Pointer(u16(text))),
		uintptr(len([]rune(text))),
		uintptr(unsafe.Pointer(&r)),
		dtCenter|dtVCenter|dtSingleLine,
	)
	pSelectObject.Call(dis.hdc, oldFont)
}

func setText(h uintptr, s string) bool {
	if lastText[h] == s {
		// 内容没变就不重设：重设会清掉用户在只读框里的选区，
		// 令牌框要靠选中才能 Ctrl+C 复制。
		return false
	}
	lastText[h] = s
	pSendMessage.Call(h, 0x000C, 0, uintptr(unsafe.Pointer(u16(s)))) // WM_SETTEXT
	return true
}

// browseFolder 弹出文件夹选择框，返回选中路径；取消返回空串。
func browseFolder(title string) string {
	var bi browseInfo
	bi.lpszTitle = u16(title)
	bi.ulFlags = bifReturnOnlyFSDirs | bifNewDialogStyle

	pid, _, _ := pSHBrowseForFolder.Call(uintptr(unsafe.Pointer(&bi)))
	if pid == 0 {
		return ""
	}
	defer pCoTaskMemFree.Call(pid)

	buf := make([]uint16, 512)
	if r, _, _ := pSHGetPathFromIDList.Call(pid, uintptr(unsafe.Pointer(&buf[0])), uintptr(len(buf))); r == 0 {
		return ""
	}
	return windows.UTF16ToString(buf)
}

func getText(h uintptr) string {
	buf := make([]uint16, 512)
	n, _, _ := pGetWindowText.Call(h, uintptr(unsafe.Pointer(&buf[0])), uintptr(len(buf)))
	return windows.UTF16ToString(buf[:n])
}

// Beat 由界面线程每秒调用一次，供看门狗判断界面线程是否卡住。
var Beat func()

// refresh 刷新界面上的状态与日志。
func refresh() {
	if Beat != nil {
		Beat()
	}
	if mainApp == nil || ctrlInfo == 0 {
		return
	}
	// 不写 stdout：界面线程上写满的管道会永久阻塞。
	// 耗时监测改由看门狗负责（它 dump 协程栈，信息更全）。
	info := mainApp.Info()

	lines := []string{
		fmt.Sprintf("版本        v%s", info["version"]),
		fmt.Sprintf("监听        %s", info["listen"]),
		fmt.Sprintf("本机访问    http://127.0.0.1:%s", info["port"]),
	}
	if info["lan"] != "" {
		lines = append(lines, fmt.Sprintf("局域网访问  http://%s:%s", info["lan"], info["port"]))
	}
	if updLabel != "" {
		lines = append(lines, updLabel)
	}
	lines = append(lines,
		fmt.Sprintf("游戏版本    %s", orDash(info["gameVersion"])),
		fmt.Sprintf("遥测状态    %s %s", info["state"], info["detail"]),
		fmt.Sprintf("已连接网页  %s", info["clients"]),
	)
	setText(ctrlInfo, strings.Join(lines, "\r\n"))
	setText(ctrlToken, info["token"])

	logs := mainApp.Logs()
	if setText(ctrlLog, strings.Join(logs, "\r\n")) {
		// 只有内容真的变了才滚到底，否则会打断用户翻看历史
		pSendMessage.Call(ctrlLog, 0x00B1, 0xFFFF, 0xFFFF) // EM_SETSEL
		pSendMessage.Call(ctrlLog, 0x00B7, 0, 0)           // EM_SCROLLCARET
	}
}

// showWindow 显示或隐藏控件。
func showWindow(h uintptr, show bool) {
	if h == 0 {
		return
	}
	if show {
		pShowWindow.Call(h, 5) // SW_SHOW
	} else {
		pShowWindow.Call(h, 0) // SW_HIDE
	}
}

// appIcon 从 exe 内嵌资源里取图标（由 rsrc 从 assets/icon.ico 生成，资源 ID 为 1）。
// 取不到就返回 0，Windows 会退回默认图标，不影响窗口创建。
func appIcon(hInst uintptr, size int) uintptr {
	const (
		imageIcon = 1
		lrShared  = 0x00008000
		iconResID = 1
	)
	h, _, _ := pLoadImage.Call(
		hInst,
		iconResID,
		imageIcon,
		uintptr(size), uintptr(size),
		lrShared,
	)
	return h
}

func orDash(s string) string {
	if strings.TrimSpace(s) == "" {
		return "-"
	}
	return s
}

func messageBox(text, title string, flags uintptr) uintptr {
	ret, _, _ := pMessageBox.Call(
		mainHwnd,
		uintptr(unsafe.Pointer(u16(text))),
		uintptr(unsafe.Pointer(u16(title))),
		flags,
	)
	return ret
}

func wndProc(hwnd uintptr, m uint32, wParam, lParam uintptr) uintptr {
	switch m {
	case wmCtlColorStatic, wmCtlColorEdit, wmCtlColorBtn:
		// 白字黑底
		pSetTextColor.Call(wParam, 0x00FFFFFF)
		pSetBkColor.Call(wParam, 0x00000000)
		return bgBrush

	case wmDrawItem:
		drawButton(hwnd, (*drawItemStruct)(unsafe.Pointer(lParam)))
		return 1

	case wmCommand:
		id := wParam & 0xFFFF
		switch id {
		case idApply:
			if mainApp != nil {
				p := strings.TrimSpace(getText(ctrlPass))
				if p != "" {
					mainApp.ReloadPassphrase(p)
					setText(ctrlPass, "")
				}
			}
		case idGameApply:
			if mainApp != nil {
				mainApp.SetGameDir(strings.TrimSpace(getText(ctrlGameDir)))
			}
		case idGameBrowse:
			if dir := browseFolder("选择游戏安装目录（含 LIVE 的那一层）"); dir != "" {
				setText(ctrlGameDir, dir)
				if mainApp != nil {
					mainApp.SetGameDir(dir)
				}
			}
		case idOpen:
			openPanel()
		case idUpdate:
			// 不能弹模态框：模态框会锁住整个窗口，表现成「未响应」。
			// 改为异步触发，结果写日志；有新版时显示「打开下载页」按钮。
			if mainApp != nil {
				mainApp.RequestUpdateCheck()
			}
		case idDownload:
			openURL(pendingURL)
		}
		return 0

	case wmTimer:
		refresh()
		popPendingUpdate()
		return 0

	case wmDestroy:
		pPostQuitMessage.Call(0)
		return 0
	}

	ret, _, _ := pDefWindowProc.Call(hwnd, uintptr(m), wParam, lParam)
	return ret
}

// popPendingUpdate 展示待提示的更新。
// 不用 MessageBox：模态框会锁住窗口，且可能弹在别的窗口后面看不出来，
// 用户只会看到「未响应」。改为在窗口里显示一个「打开下载页」按钮。
func popPendingUpdate() {
	updMu.Lock()
	rel := updPending
	updPending = nil
	updMu.Unlock()

	if rel == nil {
		return
	}

	pendingURL = rel.HTMLURL
	updLabel = fmt.Sprintf("发现新版本 %s（当前 v%s）", rel.TagName, mainApp.Info()["version"])
	showWindow(ctrlDownload, true)
	refresh()
}

func openPanel() {
	if mainApp == nil {
		return
	}
	info := mainApp.Info()
	openURL("http://127.0.0.1:" + info["port"] + "/")
}

func openURL(url string) {
	// rundll32 不会弹出控制台窗口
	_ = exec.Command("rundll32", "url.dll,FileProtocolHandler", url).Start()
}

var _ = syscall.Handle(0)
