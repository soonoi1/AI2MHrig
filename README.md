# AI2MHrig

AI2MHrig 是一个面向 UE5 MetaHuman 的 AI 视频驱动器生成流程项目。目标是通过 Web 前端上传参考图片、填写生成参数，调用 AI 生图/生视频 CLI 生成视频，再桥接到 Unreal Engine 5.8 的视频转动画/骨骼能力，最终产出可导入指定 UE 项目的 MetaHuman 面部动画和全身动作资产。

## 项目目标

构建一条本地优先、可逐步自动化的流水线：

```text
React Web UI
  -> 上传图片 + 输入生成参数
  -> 后端创建生成任务
  -> 调用即梦 CLI 生成 AI 视频
  -> 保存和预览视频结果
  -> 调用 UE5.8 自动化流程
  -> 输出 MetaHuman 面部 / 身体动作资产
  -> 导入指定 Content 目录
```

## 核心功能

- Web 前端操作界面
  - 上传参考图片
  - 输入视频生成提示词和参数
  - 选择生成面部驱动、全身动作或两者
  - 查看任务状态和生成结果
- 后端任务编排
  - 管理图片、提示词、视频、UE 输出资产
  - 调用本地 AI 视频生成 CLI
  - 记录任务状态和错误信息
- 即梦 CLI 接入
  - 通过已安装 CLI 生成视频
  - 支持图片到视频、提示词参数和输出目录管理
- UE 自动化桥接
  - 将生成视频交给 UE 5.8 视频转动画流程
  - 分别处理面部动画资产和全身动作骨骼资产
  - 输出到指定 UE 项目的 Content 路径

## 当前实现状态

当前已经形成可运行的“人物图片 -> 视频 -> 源视频素材库 -> UE 5.8 转换”工作流：

- Monorepo 工作区：`apps/web`、`apps/server`、`packages/shared`
- React + Vite + TypeScript 前端
- Express + TypeScript 后端
- 图片上传与本地存储
- 视频生成任务创建、状态保存和轮询
- Mock 视频生成 adapter，便于在即梦 CLI 参数未最终确认前保持第一阶段可用
- Jimeng CLI adapter 框架，后续根据真实 CLI 参数调整即可切换
- 源视频素材库支持分类、筛选、悬停播放、打标和本地文件导入
- 素材详情可直接进入下一阶段，并自动带入当前视频
- UE 5.8 转换任务支持持久化队列、四步进度、失败重试和完整日志
- 自动执行视频抽帧、MetaHuman 动作解算、UE 动画序列保存和 FBX 导出
- 所有新骨骼转换统一重采样为 30 帧/秒，避免不同源视频帧率造成 UE 导入子帧失败
- 已用 4 秒正脸待机视频完成真实面部转换验证，共解算 242 帧
- 标准工作台与节点工作流可以随时切换，切换栏始终固定在页面顶部
- 图片、视频和骨骼使用同一套角色归档编号，并支持按角色、情绪或状态联动筛选
- 节点内图片和视频显示真实素材，视频与骨骼预览支持鼠标悬浮播放
- 动作资产支持打开本地目录、下载单个文件，以及按当前角色和状态批量下载 ZIP 压缩包
- 已提供完整自动控制接口说明，便于接入另一个模型或 Agent 控制生成与转换
- 视频生成页右侧提供提示词预设助手，可用在线或本地模型按固定格式生成并保存自定义预设组

这里的“UE 动画序列”是虚幻引擎内部直接保存和播放的骨骼动画资产；“FBX”是可以在不同三维软件之间交换的动画文件。

## 本地运行

安装依赖：

```bash
npm install
```

启动前后端开发服务：

```bash
npm run dev
```

默认地址：

- Web: `http://localhost:5173`
- API: `http://localhost:8787`

### UE 5.8 转换配置

默认会读取本机已经验证过的 UE 5.8 环境，也可以在 `.env` 中覆盖：

```bash
UE58_EDITOR_PATH=C:\Program Files\Epic Games\UE_5.8\Engine\Binaries\Win64\UnrealEditor-Cmd.exe
UE58_PROJECT_PATH=D:\UE5\metahuman\digitaltest\CC5_HS3\AI2HM\ai2hmFACE\ai2hmFACE.uproject
UE58_TARGET_FOLDER=/Game/AI2MHRig/Generated
UE58_FACE_SKELETON_PATH=/Game/MetaHumans/Common/Face/Face_Archetype_Skeleton.Face_Archetype_Skeleton
UE58_TARGET_FRAME_RATE=30
```

这些配置的通俗含义：

- `UE58_EDITOR_PATH`：UE 5.8 命令行程序在电脑上的位置。
- `UE58_PROJECT_PATH`：专门用于转换动作的 UE 5.8 工程。
- `UE58_TARGET_FOLDER`：转换完成后，资产在 UE 内容浏览器里的保存目录。
- `UE58_FACE_SKELETON_PATH`：MetaHuman 面部骨骼在 UE 工程里的位置。
- `UE58_TARGET_FRAME_RATE`：导出的统一帧率，默认 `30`。系统会先把源视频重采样为这个帧率，再交给 UE 解算；这样导出的动画时间轴会落在整数帧上，避免导入 UE 时出现“帧率不匹配”或“子帧”报错。

全身动作还需要 Epic 在 Fab 发布的免费“MetaHuman Animator 无标记动作捕捉”插件。它负责从普通视频识别身体和手部动作；没有安装时，系统会明确显示“身体跟踪解算器未加载”，不会把失败任务当成成功。

默认使用 Mock 视频生成器：

```bash
VIDEO_PROVIDER=mock
```

Mock 模式会生成一个 SVG 预览占位文件，用于验证上传、任务状态、结果预览等第一阶段流程。

切换到即梦 CLI 模式时，复制 `.env.example` 为 `.env`，并设置：

```bash
VIDEO_PROVIDER=jimeng
JIMENG_CLI_PATH=jimeng
JIMENG_SHELL=bash
```

然后根据真实即梦 CLI 参数调整 `apps/server/src/adapters/jimengAdapter.ts`。

## 验证命令

```bash
npm run check
npm run build
```
## MVP 路线

### MVP 0.1：Web 到视频生成

优先打通：

```text
React 上传图片 -> 输入 prompt -> 后端任务 -> 即梦 CLI -> 生成视频 -> 前端预览
```

这一阶段不依赖 UE，主要验证即梦 CLI 的自动化能力和 Web 任务系统。

### MVP 0.2：UE 手动转换验证

将 MVP 0.1 生成的视频手动导入 UE5.8，验证：

- 面部视频是否能稳定生成 MetaHuman 面部动画
- 全身视频是否能生成可重定向到 MetaHuman 的身体动画
- UE 输出资产的真实类型、路径和依赖
- 是否可通过 Python、Commandlet 或 Editor Utility 自动化

### MVP 0.3：UE 自动化转换

在验证 UE 流程后，将转换过程脚本化：

```text
生成视频 -> 调用 UnrealEditor.exe / Python 脚本 -> 导入视频 -> 转换动画 -> 保存资产 -> 返回资产路径
```

## 当前关键风险

- UE5.8 的视频转 MetaHuman 骨骼能力需要实机验证，尤其是普通 AI 视频转全身动作。
- AI 生成视频可能存在角色漂移、肢体遮挡、手脚不稳定等问题，会影响动作捕捉质量。
- 面部驱动和全身动作最好分开生成不同规格的视频，而不是依赖同一条视频。
- 即梦 CLI 的命令行参数、登录态、输出路径、Windows/bash/WSL 兼容性需要单独验证。

## 文档

- [当前需求规划、阶段进展与交接](docs/current-plan-and-handoff.md) — 最新三阶段工作流、资产管理目标、已验证 UE Face 流程和下一步技术路径
- [需求与规划](docs/requirements-and-roadmap.md)
- [即梦 CLI 接入说明](docs/jimeng-cli-notes.md)
- [UE5.8 阶段预留说明](docs/ue-validation-notes.md)
- [自动控制程序接入说明](docs/agent-control-guide.md) — 角色归档、接口字段、生成顺序、状态轮询和批量下载

## 建议技术栈

- 前端：React + Vite + TypeScript
- UI：Tailwind CSS / shadcn-ui
- 后端：Node.js 或 Python FastAPI
- 存储：本地文件系统 + JSON/SQLite 任务记录
- UE 自动化：Unreal Python、Editor Utility、Commandlet 或自定义插件

## 预期输出资产

每个生成任务建议输出到独立目录：

```text
/Game/AI2MH/Generated/{JobId}/
  Source/
  Video/
  Face/
  Body/
  Sequences/
  Preview/
```

其中主要资产分为：

- 面部动画资产
- 全身动作骨骼 / 动画资产
- 可选 Level Sequence / Preview 资产
# 局域网访问

运行 `npm run start:lan` 后，项目会构建网页并在本机 `8790` 端口提供服务。同一局域网内的同事可使用启动日志中的 `LAN access` 地址访问，例如 `http://10.122.85.96:8790`。

图片、视频和骨骼文件通过同一个网页地址提供预览或下载。同事电脑无法直接打开服务器电脑上的资源管理器目录，因此远程使用“下载副本”；“打开文件夹”用于服务器本机操作。

如果同事无法连接，需要在 Windows 防火墙中允许 TCP 端口 `8790` 的专用网络入站访问。

需要长期运行时，以 PowerShell 执行 `scripts/install-lan-server.ps1`。它会建立名为 `AI2MHrig-LAN` 的登录自启动任务，并在后台提供服务。
