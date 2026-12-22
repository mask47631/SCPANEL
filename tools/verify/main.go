//go:build verify

// verify 验证发布版 exe 的两件事：
//  1. 以「双击」等效的方式启动（不继承控制台），确认没有多出 CMD 窗口
//  2. 枚举该进程的所有顶层窗口，确认主窗口存在、未卡死、图标资源已加载
//
// 用法：go run -tags verify ./tools/verify <exe 路径>
package main

import (
	"fmt"
	"os"
	"os/exec"
	"syscall"
	"time"
	"unsafe"
)

var (
	user32              = syscall.NewLazyDLL("user32.dll")
	pEnumWindows        = user32.NewProc("EnumWindows")
	pIsWindowVisible    = user32.NewProc("IsWindowVisible")
	pGetWindowTextW     = user32.NewProc("GetWindowTextW")
	pGetClassNameW      = user32.NewProc("GetClassNameW")
	pGetWindowThreadPID = user32.NewProc("GetWindowThreadProcessId")
	pIsHungAppWindow    = user32.NewProc("IsHungAppWindow")
	pGetClassLongPtrW   = user32.NewProc("GetClassLongPtrW")
)

type winInfo struct {
	hwnd    uintptr
	pid     uint32
	visible bool
	hung    bool
	class   string
	title   string
}

func main() {
	if len(os.Args) < 2 {
		fmt.Fprintln(os.Stderr, "用法: verify <exe>")
		os.Exit(1)
	}
	exe := os.Args[1]

	// DETACHED_PROCESS：完全不继承父进程的控制台，等效于资源管理器里双击。
	// 不能设 HideWindow：那会让 STARTUPINFO 带上 SW_HIDE，
	// 程序首次 ShowWindow 会继承它，窗口就「不可见」了——是测试假象，不是 exe 的问题。
	cmd := exec.Command(exe)
	cmd.SysProcAttr = &syscall.SysProcAttr{
		CreationFlags: 0x00000008, // DETACHED_PROCESS
	}
	if err := cmd.Start(); err != nil {
		fmt.Fprintln(os.Stderr, "启动失败:", err)
		os.Exit(1)
	}
	pid := uint32(cmd.Process.Pid)
	fmt.Printf("已启动 PID=%d（DETACHED_PROCESS，不继承控制台）\n", pid)

	time.Sleep(5 * time.Second)

	wins := enumWindows(pid)
	fmt.Printf("\n该进程的顶层窗口共 %d 个（含不可见）：\n", len(wins))
	hasConsole := false
	hasMain := false
	for _, w := range wins {
		mark := ""
		// ConsoleWindowClass 是控制台宿主窗口的类名
		if w.class == "ConsoleWindowClass" || w.class == "PseudoConsoleWindow" {
			mark = "  ★CMD 窗口★"
			hasConsole = true
		}
		if w.class == "SCPANELMainWnd" {
			hasMain = true
			if !w.visible {
				mark += "  （不可见）"
			}
		}
		state := "正常"
		if w.hung {
			state = "★未响应★"
		}
		fmt.Printf("  hwnd=0x%X visible=%v %s class=%q title=%q%s\n",
			w.hwnd, w.visible, state, w.class, w.title, mark)
	}

	fmt.Println()
	if hasConsole {
		fmt.Println("✗ 失败：检测到 CMD 窗口")
	} else {
		fmt.Println("✓ 没有 CMD 窗口")
	}
	if !hasMain {
		fmt.Println("✗ 失败：主窗口不存在")
	} else {
		fmt.Println("✓ 主窗口存在")
	}

	// 查图标：图标是注册窗口类时通过 hIcon / hIconSm 设的，
	// 所以要读窗口类的 GCLP_HICON / GCLP_HICONSM，不能用 WM_GETICON——
	// 那是查 WM_SETICON 显式设的图标，本程序没用，返回 0 属正常。
	// GCLP_HICON / GCLP_HICONSM 是负数索引，转 uintptr 要按补码算，
	// 直接传常量会编译报 overflow。
	const (
		gclpHIcon   = uintptr(^uintptr(13)) // -14
		gclpHIconSm = uintptr(^uintptr(33)) // -34
	)
	for _, w := range wins {
		if w.class != "SCPANELMainWnd" || !w.visible {
			continue
		}
		big, _, _ := pGetClassLongPtrW.Call(w.hwnd, gclpHIcon)
		small, _, _ := pGetClassLongPtrW.Call(w.hwnd, gclpHIconSm)
		fmt.Printf("窗口类图标句柄：大=0x%X 小=0x%X\n", big, small)
		if big == 0 && small == 0 {
			fmt.Println("✗ 窗口类未设置图标")
		} else {
			fmt.Println("✓ 窗口类图标已设置")
		}
		break
	}

	_ = cmd.Process.Kill()
}

func enumWindows(targetPID uint32) []winInfo {
	var out []winInfo
	cb := syscall.NewCallback(func(h uintptr, _ uintptr) uintptr {
		var pid uint32
		pGetWindowThreadPID.Call(h, uintptr(unsafe.Pointer(&pid)))
		if pid != targetPID {
			return 1
		}
		vis, _, _ := pIsWindowVisible.Call(h)
		hung, _, _ := pIsHungAppWindow.Call(h)

		tb := make([]uint16, 256)
		n, _, _ := pGetWindowTextW.Call(h, uintptr(unsafe.Pointer(&tb[0])), 256)
		cb := make([]uint16, 256)
		cn, _, _ := pGetClassNameW.Call(h, uintptr(unsafe.Pointer(&cb[0])), 256)

		out = append(out, winInfo{
			hwnd:    h,
			pid:     pid,
			visible: vis != 0,
			hung:    hung != 0,
			class:   syscall.UTF16ToString(cb[:cn]),
			title:   syscall.UTF16ToString(tb[:n]),
		})
		return 1
	})
	pEnumWindows.Call(cb, 0)
	return out
}
