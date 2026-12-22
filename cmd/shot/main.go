//go:build shot

// 窗口排查工具：枚举顶层窗口并截图。
// 只用于开发期检查界面，不参与交付。
package main

import (
	"flag"
	"fmt"
	"image"
	"image/png"
	"os"
	"time"
	"unsafe"

	"golang.org/x/sys/windows"
)

var (
	user32 = windows.NewLazySystemDLL("user32.dll")
	gdi32  = windows.NewLazySystemDLL("gdi32.dll")

	pFindWindow      = user32.NewProc("FindWindowW")
	pGetDC              = user32.NewProc("GetDC")
	pSetForegroundWindow = user32.NewProc("SetForegroundWindow")
	pBitBlt             = gdi32.NewProc("BitBlt")
	pEnumWindows     = user32.NewProc("EnumWindows")
	pIsWindowVisible = user32.NewProc("IsWindowVisible")
	pGetWindowTextW  = user32.NewProc("GetWindowTextW")
	pGetClassNameW   = user32.NewProc("GetClassNameW")
	pGetWindowRect   = user32.NewProc("GetWindowRect")
	pGetWindowDC     = user32.NewProc("GetWindowDC")
	pReleaseDC       = user32.NewProc("ReleaseDC")
	pPrintWindow     = user32.NewProc("PrintWindow")
	pCreateCompatDC  = gdi32.NewProc("CreateCompatibleDC")
	pCreateCompatBmp = gdi32.NewProc("CreateCompatibleBitmap")
	pSelectObject    = gdi32.NewProc("SelectObject")
	pGetDIBits       = gdi32.NewProc("GetDIBits")
	pDeleteDC        = gdi32.NewProc("DeleteDC")
	pDeleteObject    = gdi32.NewProc("DeleteObject")
)

type rect struct {
	Left, Top, Right, Bottom int32
}

type bitmapInfoHeader struct {
	Size          uint32
	Width         int32
	Height        int32
	Planes        uint16
	BitCount      uint16
	Compression   uint32
	SizeImage     uint32
	XPelsPerMeter int32
	YPelsPerMeter int32
	ClrUsed       uint32
	ClrImportant  uint32
}

type bitmapInfo struct {
	Header bitmapInfoHeader
	Colors [3]uint32
}

type winInfo struct {
	hwnd   uintptr
	title  string
	class  string
	w, h   int
	visibl bool
}

var found []winInfo

func enumProc(hwnd uintptr, _ uintptr) uintptr {
	vis, _, _ := pIsWindowVisible.Call(hwnd)

	tb := make([]uint16, 256)
	n, _, _ := pGetWindowTextW.Call(hwnd, uintptr(unsafe.Pointer(&tb[0])), 256)
	title := windows.UTF16ToString(tb[:n])

	cb := make([]uint16, 256)
	cn, _, _ := pGetClassNameW.Call(hwnd, uintptr(unsafe.Pointer(&cb[0])), 256)
	class := windows.UTF16ToString(cb[:cn])

	var r rect
	pGetWindowRect.Call(hwnd, uintptr(unsafe.Pointer(&r)))

	if title != "" || class == "SCPANELMainWnd" {
		found = append(found, winInfo{
			hwnd: hwnd, title: title, class: class,
			w: int(r.Right - r.Left), h: int(r.Bottom - r.Top),
			visibl: vis != 0,
		})
	}
	return 1
}

func main() {
	list := flag.Bool("list", false, "列出窗口")
	hwndFlag := flag.Uint64("hwnd", 0, "按句柄截图")
	title := flag.String("title", "", "按标题截图")
	out := flag.String("o", "shot.png", "输出文件")
	screen := flag.Bool("screen", false, "从真实屏幕捕获而非 PrintWindow")
	flag.Parse()

	if *list {
		cb := windows.NewCallback(enumProc)
		pEnumWindows.Call(cb, 0)
		fmt.Printf("%-12s %-7s %-22s %-24s %s\n", "HWND", "可见", "类名", "标题", "尺寸")
		for _, w := range found {
			fmt.Printf("0x%-10X %-7v %-22s %-24s %dx%d\n",
				w.hwnd, w.visibl, w.class, w.title, w.w, w.h)
		}
		return
	}

	var target uintptr
	if *hwndFlag != 0 {
		target = uintptr(*hwndFlag)
	} else if *title != "" {
		name, _ := windows.UTF16PtrFromString(*title)
		target, _, _ = pFindWindow.Call(0, uintptr(unsafe.Pointer(name)))
	}
	if target == 0 {
		fmt.Println("未指定有效窗口")
		os.Exit(1)
	}

	var r rect
	pGetWindowRect.Call(target, uintptr(unsafe.Pointer(&r)))
	w := int(r.Right - r.Left)
	h := int(r.Bottom - r.Top)
	if w <= 0 || h <= 0 {
		fmt.Println("窗口尺寸异常:", w, h)
		os.Exit(1)
	}

	hdcSrc, _, _ := pGetWindowDC.Call(target)
	defer pReleaseDC.Call(target, hdcSrc)

	hdcDst, _, _ := pCreateCompatDC.Call(hdcSrc)
	defer pDeleteDC.Call(hdcDst)

	hbmp, _, _ := pCreateCompatBmp.Call(hdcSrc, uintptr(w), uintptr(h))
	defer pDeleteObject.Call(hbmp)

	old, _, _ := pSelectObject.Call(hdcDst, hbmp)

	var ok uintptr
	if *screen {
		// 从桌面 DC 抓真实屏幕内容，反映用户实际看到的画面。
		// PrintWindow 对某些控件（如 STATIC/EDIT）渲染不出父窗口给的颜色，
		// 会让白底黑字的假象骗过检查。
		pSetForegroundWindow.Call(target)
		time.Sleep(400 * time.Millisecond)
		hdcScreen, _, _ := pGetDC.Call(0)
		pBitBlt.Call(hdcDst, 0, 0, uintptr(w), uintptr(h),
			hdcScreen, uintptr(r.Left), uintptr(r.Top), 0x00CC0020)
		pReleaseDC.Call(0, hdcScreen)
		fmt.Println("屏幕捕获模式")
	} else {
		ok, _, _ = pPrintWindow.Call(target, hdcDst, 2)
		fmt.Printf("PrintWindow=%d 尺寸=%dx%d\n", ok, w, h)
	}

	var bi bitmapInfo
	bi.Header.Size = uint32(unsafe.Sizeof(bi.Header))
	bi.Header.Width = int32(w)
	bi.Header.Height = int32(h)
	bi.Header.Planes = 1
	bi.Header.BitCount = 32
	bi.Header.Compression = 0

	buf := make([]byte, w*h*4)
	pGetDIBits.Call(hdcDst, hbmp, 0, uintptr(h),
		uintptr(unsafe.Pointer(&buf[0])),
		uintptr(unsafe.Pointer(&bi)),
		0)

	pSelectObject.Call(hdcDst, old)

	img := image.NewRGBA(image.Rect(0, 0, w, h))
	for y := 0; y < h; y++ {
		srcRow := (h - 1 - y) * w * 4
		dstRow := y * w * 4
		for x := 0; x < w; x++ {
			s := srcRow + x*4
			d := dstRow + x*4
			img.Pix[d+0] = buf[s+2]
			img.Pix[d+1] = buf[s+1]
			img.Pix[d+2] = buf[s+0]
			img.Pix[d+3] = 255
		}
	}

	f, err := os.Create(*out)
	if err != nil {
		fmt.Println("创建文件失败:", err)
		os.Exit(1)
	}
	defer f.Close()
	if err := png.Encode(f, img); err != nil {
		fmt.Println("编码失败:", err)
		os.Exit(1)
	}
	fmt.Println("已保存", *out)
}
