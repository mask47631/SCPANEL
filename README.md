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

# exe
cd ..
go build -ldflags="-s -w -X main.version=0.1.0" -o scpanel.exe ./cmd/scpanel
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

## 许可

本仓库代码以 MIT 许可发布。使用的官方 SDK 与遥测接口受
[Star Citizen Developer Terms and Licence](https://developers.robertsspaceindustries.com/sc/sdk/5.0.0/telemetry/) 约束。
