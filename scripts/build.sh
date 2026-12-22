#!/usr/bin/env bash
# 本地构建 exe，版本号取自最近的 git 标签。
#
# 不传 -X main.version 的话，exe 会用 main.go 里的默认值，
# 界面上显示的版本与实际发布版本不符——这个脚本就是为了避免这种误导。
set -euo pipefail

cd "$(dirname "$0")/.."

# 版本优先用命令行参数，否则取最近的标签
VERSION="${1:-}"
if [ -z "$VERSION" ]; then
  if TAG=$(git describe --tags --abbrev=0 2>/dev/null); then
    VERSION="${TAG#v}"
  else
    VERSION="dev"
  fi
fi

echo "构建版本: $VERSION"

# 前端产物要内嵌进二进制，必须先构建前端
if [ ! -d web/dist ]; then
  echo "未找到 web/dist，先构建前端…"
  (cd web && npm ci && npm run build)
fi

# -H=windowsgui：GUI 子系统，双击运行不弹 CMD 窗口
go build -ldflags="-s -w -H=windowsgui -X main.version=$VERSION" -o scpanel.exe ./cmd/scpanel

echo "完成: scpanel.exe"
ls -la scpanel.exe
