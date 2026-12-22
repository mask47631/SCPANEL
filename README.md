# SCPANEL

星际公民（Star Citizen）遥测面板 —— 一个把游戏官方 Telemetry 接口桥接给网页的 Windows 程序。

> **非官方项目。** 与 Cloud Imperium Games 及 Roberts Space Industries 无关，
> 未获其认可或支持。Star Citizen 是 Cloud Imperium Rights LLC 的商标。

## 工作方式

```
游戏客户端 ──gRPC──> SCPANEL.exe ──WebSocket──> 网页（内嵌 / GitHub Pages）
  127.0.0.1:2942      桥接层，多网页扇出         scpanel.lonisle.com
```

浏览器无法直连游戏的 gRPC 服务，所以由 exe 做桥接：维持一条到游戏的遥测流，
再扇出给任意多个网页，同时把网页上玩家主动发起的动作转回游戏。

## 边界

本工具**只**通过游戏官方提供的 Telemetry 接口工作：

- 不修改游戏文件、不读取游戏内存、不注入、不 Hook
- 不使用虚拟键鼠模拟输入
- 不自动化玩法，不含任何循环或定时触发逻辑
- 写接口只暴露官方列出的非战斗动作（官方已排除开火、导弹、锁定等）
- 功率分配（power triangle）官方接口未提供，因此不支持

危险动作（自毁、弹射、全船断电、舱门舱口解锁等）在界面上用红色标出，
需要两步确认后才触发；exe 侧强制校验确认标记，前端无法绕过。

## 使用

1. 游戏内开启遥测：**Options → Comms, FOIP, VR & Head Tracking → Game Telemetry = Yes**
   （需要触发动作时同时开启 **Game Telemetry Actions**）
2. 启动 `scpanel.exe`，窗口会显示监听地址与访问令牌
3. 浏览器打开 `http://127.0.0.1:8787/`，填入令牌连接

局域网或 GitHub Pages 访问需要 exe 监听 `0.0.0.0`（默认）。

> 浏览器限制：HTTPS 页面访问本地地址需要授权「本地网络访问」。
> 网页必须填 IP 字面量，不能填域名。Safari 不支持该路径。

## 构建

需要 Go 1.26+ 与 Node 22+。

```bash
# 前端（产物会被内嵌进 exe）
cd web
npm ci
npm run build

# exe（版本号自动取最近的 git 标签）
cd ..
./scripts/build.sh
```

也可以手动指定版本：

```bash
go build -ldflags="-s -w -H=windowsgui -X main.version=0.1.7" -o scpanel.exe ./cmd/scpanel
```

**不传 `-X main.version` 时版本显示为 `dev`** —— 这是有意为之，
避免本地构建显示一个与实际发布版本不符的旧版本号。

`-H=windowsgui` 把可执行文件切成 GUI 子系统，双击运行时不会再弹出一个 CMD 窗口。
调试时如果想在终端里看日志，去掉这个参数即可（exe 窗口内的日志面板不受影响）。

### 图标

exe 的图标来自 `assets/icon.ico`，已通过 `cmd/scpanel/rsrc_windows_amd64.syso`
嵌入二进制（提交在仓库里，构建时无需额外工具）。窗口标题栏与任务栏图标
由 `internal/ui/win.go` 在注册窗口类时从该资源加载。

网站图标是 `web/public/icon.svg`，两者同款。改动图标后需要重新生成资源：

```bash
# 1. 把 icon.svg 渲染成多尺寸 PNG（需要 Playwright 或任意 SVG 渲染工具）
# 2. 打包成 ico
go run -tags mkico ./tools/mkico assets/icon.ico assets/icon-png/icon-*.png
# 3. 生成资源文件
go install github.com/akavel/rsrc@latest
rsrc -ico assets/icon.ico -o cmd/scpanel/rsrc_windows_amd64.syso
```

`internal/pb/` 下的 gRPC 代码已随仓库提交，克隆后无需 protoc 即可编译。
如需重新生成（官方 SDK 更新后）：

```bash
protoc -I proto \
  --go_out=internal/pb --go_opt=paths=source_relative \
  --go_opt=Msc/game/telemetry/v1/api.proto=scpanel/internal/pb/telemetryv1 \
  --go_opt=Msc/game/telemetry/v1/types.proto=scpanel/internal/pb/telemetryv1 \
  --go-grpc_out=internal/pb --go-grpc_opt=paths=source_relative \
  --go-grpc_opt=Msc/game/telemetry/v1/api.proto=scpanel/internal/pb/telemetryv1 \
  --go-grpc_opt=Msc/game/telemetry/v1/types.proto=scpanel/internal/pb/telemetryv1 \
  proto/sc/game/telemetry/v1/api.proto proto/sc/game/telemetry/v1/types.proto
```

## 发布

推送 `v*` 标签触发打包与 Release：

```bash
git tag v0.1.0
git push origin v0.1.0
```

`main` 分支推送时自动部署前端到 GitHub Pages（域名 `scpanel.lonisle.com`）。

## 开发工具

`cmd/probe`（遥测探测）与 `cmd/shot`（窗口截图）带 build tag，不参与主构建：

```bash
go build -tags probe -o probe.exe ./cmd/probe   # SC_PASS=<遥测口令> ./probe.exe -actions
go build -tags shot  -o shot.exe  ./cmd/shot    # ./shot.exe -list
```

`tools/verify` 用来验证发布版的两个硬要求——双击启动不弹 CMD 窗口、窗口图标已加载：

```bash
go run -tags verify ./tools/verify ./scpanel.exe
```

## 许可

本仓库代码以 MIT 许可发布。使用的官方 SDK 与遥测接口受
[Star Citizen Developer Terms and Licence](https://developers.robertsspaceindustries.com/sc/sdk/5.0.0/telemetry/) 约束。
