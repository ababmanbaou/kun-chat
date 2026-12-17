# 鲲chat

[English](README.en.md) | 中文

一个本地运行的 Live2D 桌面宠物（Windows / Electron）。角色浮在桌面上，会跟着鼠标看、转头、倾身；悬浮条负责输入和菜单；右键打开聊天历史，支持透明窗口、可替换背景图和可调字号/字色，字色和字号会同步到桌宠的说话气泡。界面支持**中文 / English** 切换（设置窗 → 00 · 语言）。

> 只用在本机：本地服务只监听 `127.0.0.1`，配置、令牌、聊天记录都存在 `.data/`，不会自动上传。可选的「动作 AI」默认关闭；只有你自己填了 API 地址和密钥并使用时，动作描述才会发给你配置的服务。

## 功能

- **界面语言**：中文 / English，在设置窗顶部切换，所有窗口即时生效；聊天内容和动作词库等数据保持原文。
- **桌宠窗口**：透明、无边框、置顶；窗口固定 420×640，支持取景 / 缩放、30 或 60 帧、鼠标追踪。
- **悬浮条**：输入框 + 发送，Enter 发送、Shift+Enter 换行；右键打开聊天历史，`⋯` 打开菜单（鼠标穿透、隐藏角色、重置位置、退出）。
- **聊天历史**：16:9 默认窗、可自由拖拽缩放、无边框透明；字体大小、字体颜色可调，字色和字号同步到桌宠说话气泡；支持换背景图并单独调背景图透明度、面板透明度。
- **动作系统**：本地动作词典（关键词 → 关键帧）、预制动作库、动作编排 / 动作制作 / 动作库 / 鼠标追踪 / 逐帧验证台。
- **本地服务**：Node HTTP 服务，默认 `127.0.0.1:61952`；`/api/*` 与 `/v1/*` 需要 `.data/integration-token`，SSE 走 `?token=`。
- **可选 AI 动作**：在设置里填 OpenAI 兼容接口（如 DeepSeek）的 baseURL / apiKey / model，默认关闭 `allowAIAction`。

## 快速开始

### 环境

- Windows 10/11
- Node.js 18+（npm 随 Node 安装）

### 运行

```powershell
npm install
npm start
```

`npm start` 会用 Electron 启动 `main.cjs`，由它拉起本地的 `server.mjs` 服务。首次运行会自动生成 `.data/config.json`、`.data/integration-token` 等文件。

## 本仓库不包含的第三方素材

因为授权原因，仓库**不包含** Live2D 模型和 Cubism 运行时文件。启动前需要自己准备并放到指定位置：

### 1. Live2D 模型（`model/`）

把你有权使用的 Live2D Cubism 4 模型放进 `model/`。代码目前按这个路径加载：

```
model/大肥鱼.model3.json
```

如果不叫这个名字，请修改：

- `web/pet.html` 中的 `MODEL_DIR`
- `web/verify.html` 中的 `MODEL_DIR`

表情 / 动作名（例如 `脸红`、`圈圈眼`）是在 `web/pet.html` 里按原模型写死的，换成别的模型时可能要对应调整。

### 2. 前端运行时（`web/vendor/`）

需要下面三个文件（文件名保持不变）：

| 文件 | 来源 |
|---|---|
| `pixi.min.js` | PixiJS v6.5.10（MIT）：`pixi.js` 的 `dist/browser/pixi.min.js` |
| `live2dcubismcore.min.js` | Live2D Cubism SDK for Web 的 `Cubism Core`，须遵守 Live2D 授权协议 |
| `cubism4.min.js` | `pixi-live2d-display` 的 Cubism 4 打包版 |

### 3. 可选：`web/performances/`

预制表演动作（JSON）目录；没有这个目录也能启动，动作编排里会提示目录为空。

## 本地数据与隐私

- `.data/`：运行数据，**已加入 `.gitignore`，不要提交**
  - `config.json` 里可能有你在设置页填入的 `actionAI.apiKey` 明文（掩码只在界面显示）
  - `integration-token`、聊天历史 `chat-history.json`、历史聊天背景 `chat-bg.bin`
- `logs/`：运行日志，已忽略。
- 本地服务校验 Host / Origin / `Sec-Fetch-Site`，只接受本机同源请求；静态文件只开放 `/web/` 和 `/model/`。
- 请不要把 `.data/`、`logs/` 或任何导出的聊天记录发到公开仓库。

## 仓库结构

```
kun-chat/
├─ main.cjs          Electron 主进程：窗口、托盘、IPC、拖拽
├─ preload.cjs       contextBridge 暴露给页面的 API
├─ server.mjs        本地 HTTP/SSE 服务、配置、聊天历史
├─ lib/              动作词典、编排、关键帧工具
├─ web/              页面与前端资源（history / pet / orb / index / …）
└─ package.json
```

## 许可证

代码采用 MIT License，见 [LICENSE](LICENSE)。仓库不包含 Live2D 模型与 Live2D Cubism Core；这些第三方素材由你自己引入，遵循其各自授权条款。
