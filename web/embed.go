package web

import "embed"

// Dist 是前端构建产物，构建 exe 时内嵌进二进制。
//
//go:embed all:dist
var Dist embed.FS
