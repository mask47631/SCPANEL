# SCPANEL 开发文档

面向想自己构建、修改代码的人。使用说明见 [README](../README.md)。

## 工作方式

```
游戏客户端 ──gRPC──> SCPANEL.exe ──WebSocket──> 网页（内嵌 / GitHub Pages）
  127.0.0.1:2942      桥接层，多网页扇出         scpanel.lonisle.com
```

浏览器无法直连游戏的 gRPC 服务，所以由 exe 做桥接：维持一条到游戏的遥测流，
再扇出给任意多个网页，同时把网页上玩家主动发起的动作转回游戏。

- 官方 Telemetry：gRPC `127.0.0.1:2942`，服务 `sc.game.telemetry.v1.GameTelemetryService`
- 用到的 RPC：`TelemetryStream`、`ListTriggerableActions`、`TriggerGameAction`
- 遥测口令：留空时从游戏 profile 的 `attributes.xml` 自动读取

## 目录结构

```
cmd/scpanel        程序入口：配置、遥测、HTTP、缓存、看门狗
cmd/probe          遥测探测（build tag: probe）
cmd/shot           窗口截图（build tag: shot）
internal/telemetry gRPC 客户端、重连、口令、动作列表
internal/server    HTTP、WebSocket 扇出、鉴权、动作结果
internal/hub       WebSocket 连接的扇出
internal/actions   危险动作策略
internal/config    配置、游戏目录与版本读取
internal/ui        原生 Win32 窗口
internal/update    GitHub Release 更新检测
internal/pb        生成的 gRPC 代码（随仓库提交，克隆后无需 protoc）
proto/             官方遥测 proto 定义
web/               React + Vite + PWA 前端
  src/lib/widgets.js    圆环 / 数值 / 区块的数据定义（id + 取数函数）
  src/lib/layout.js     组件注册表、默认布局、读写校验、增删移动的纯函数、导入导出
  src/lib/telemetry.js  遥测字段读取与格式化
  src/components/       Panel / Row / Item / LayoutEditor / ComponentPicker 等
scripts/build.sh   本地构建
tools/mkico        图标打包
tools/verify       发布版验证（不弹 CMD、图标已加载）
```

## 环境

- Go 1.26+（`go.mod` 声明 1.26.0）
- Node 22+

## 构建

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
go build -ldflags="-s -w -H=windowsgui -X main.version=0.2.0" -o scpanel.exe ./cmd/scpanel
```

**不传 `-X main.version` 时版本显示为 `dev`** —— 这是有意为之，
避免本地构建显示一个与实际发布版本不符的旧版本号。

`-H=windowsgui` 把可执行文件切成 GUI 子系统，双击运行时不会再弹出一个 CMD 窗口。
调试时如果想在终端里看日志，去掉这个参数即可（exe 窗口内的日志面板不受影响）。

## 版本号

两个地方都要改，否则界面上会对不上：

- **exe** 的版本号：编译时由 `-X main.version` 注入，本地构建取最近的 git 标签，CI 取标签名。
- **网页**的版本号：来自 `web/package.json` 的 `version` 字段（构建时注入 `__APP_VERSION__`），
  改动后要同步 `web/package-lock.json`（`npm install --package-lock-only`）。

发版时两者保持一致，例如标签 `v0.2.0` 对应 `web/package.json` 的 `0.2.0`。

## 前端布局模型

面板主体 = 若干「行」，每行是一串组件 id（`btn.*` / `ring.*` / `tile.*` / `block.*`）。

- 组件清单在 `lib/widgets.js`（圆环、数值、区块）与 `SystemButtons.jsx`（按钮）；
  `lib/layout.js` 把它们汇总成注册表 `ITEMS`，配置里出现不认识的 id 一律忽略。
- 配置结构：`{ version, globalSize, rows: [{ id, name, size, items }] }`，
  `size` 为 `null` 表示跟随全局。保存在浏览器 localStorage，不上传、不同步。
- 尺寸：每行用自己的 `--btn` 决定按钮、圆环、数值方块的尺寸；
  缩放单位 `--u = --btn / 6`，组件内部的间距与字号都乘它，所以整块等比缩放。
- 溢出：`useFitScale` 在内容超出视口时缩小根字号整体适配；
  编辑态冻结字号（沿用正常态最近一次算出的值）并改为滚动，避免摆布局时看到的尺寸与实际不符。
- 编辑态下按钮不触发动作：点击由外层的行拿去做「选中组件」。

## 图标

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

## 重新生成 gRPC 代码

`internal/pb/` 下的代码已随仓库提交，克隆后无需 protoc 即可编译。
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
git tag v0.2.0
git push origin v0.2.0
```

`main` 分支推送时自动部署前端到 GitHub Pages（域名 `scpanel.lonisle.com`）。

流水线在 `.github/workflows/`：

- `release.yml`：构建前端 → 构建 exe（版本取标签名）→ 创建 Release 并上传 `scpanel.exe`。
- `pages.yml`：构建前端 → 部署到 GitHub Pages。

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

## 仓库约定

- 需求文档与开发记忆不上传仓库（`.workbuddy/`、`docs/internal/`、`REQUIREMENTS.md` 等已在 `.gitignore` 中）。
- `scpanel.json`（含访问令牌与可能的遥测口令）绝不能提交。
- 涉及游戏的自动化只允许走官方接口；需要真实操作游戏的环节由人完成。
