//go:build mkico

// mkico 把一组 PNG 打包成 Windows .ico。
// 用法：go run -tags mkico ./tools/mkico <输出.ico> <png...>
package main

import (
	"bytes"
	"encoding/binary"
	"fmt"
	"image/png"
	"os"
)

func main() {
	if len(os.Args) < 3 {
		fmt.Fprintln(os.Stderr, "用法: mkico <out.ico> <png...>")
		os.Exit(1)
	}
	out := os.Args[1]
	files := os.Args[2:]

	type entry struct {
		w, h int
		data []byte
	}
	entries := make([]entry, 0, len(files))

	for _, f := range files {
		raw, err := os.ReadFile(f)
		if err != nil {
			fmt.Fprintln(os.Stderr, "读取失败:", f, err)
			os.Exit(1)
		}
		// 只接受 PNG：Vista 以后的 Windows 支持 PNG 压缩的图标条目，
		// 不必自己生成 BMP 掩码，省事且带 alpha。
		cfg, err := png.DecodeConfig(bytes.NewReader(raw))
		if err != nil {
			fmt.Fprintln(os.Stderr, "不是合法 PNG:", f, err)
			os.Exit(1)
		}
		entries = append(entries, entry{cfg.Width, cfg.Height, raw})
	}

	var buf bytes.Buffer
	// ICONDIR: reserved=0, type=1(icon), count
	binary.Write(&buf, binary.LittleEndian, uint16(0))
	binary.Write(&buf, binary.LittleEndian, uint16(1))
	binary.Write(&buf, binary.LittleEndian, uint16(len(entries)))

	// 目录项：先占位，算好偏移再回填
	dirPos := buf.Len()
	for i := 0; i < len(entries); i++ {
		buf.Write(make([]byte, 16))
	}
	offsets := make([]int, len(entries))
	for i, e := range entries {
		offsets[i] = buf.Len()
		buf.Write(e.data)
	}

	dir := buf.Bytes()[dirPos : dirPos+16*len(entries)]
	for i, e := range entries {
		p := dir[i*16 : i*16+16]
		// 宽高为 0 表示 256
		w, h := byte(e.w), byte(e.h)
		if e.w >= 256 {
			w = 0
		}
		if e.h >= 256 {
			h = 0
		}
		p[0] = w
		p[1] = h
		p[2] = 0 // 调色板数（真彩色为 0）
		p[3] = 0 // 保留
		binary.LittleEndian.PutUint16(p[4:], 1)  // 颜色平面数
		binary.LittleEndian.PutUint16(p[6:], 32) // 位深
		binary.LittleEndian.PutUint32(p[8:], uint32(len(e.data)))
		binary.LittleEndian.PutUint32(p[12:], uint32(offsets[i]))
	}

	if err := os.WriteFile(out, buf.Bytes(), 0o644); err != nil {
		fmt.Fprintln(os.Stderr, "写入失败:", err)
		os.Exit(1)
	}
	fmt.Printf("已生成 %s（%d 个尺寸，%d 字节）\n", out, len(entries), buf.Len())
}
