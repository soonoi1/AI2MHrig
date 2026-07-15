# AI2MHrig 当前需求规划、进展与技术路径交接

更新时间：2026-07-15

## 2026-07-15 最新进展

- 标准工作台与 React Flow 节点工作流共用图片、视频和动作资产。
- 节点工作流已支持完整参数、真实素材选择、视频预览、运行到当前节点、缓存、进度、撤销重做和复制粘贴。
- 新增 `characterId` 角色归档编号、`characterName` 角色名称、`stateTag` 情绪/状态分类，字段从人物图片自动传到视频和骨骼。
- 顶部新增全局角色与状态筛选，标准工作台和节点工作流同步生效。
- 动作资产可按筛选结果批量下载，压缩包按角色和状态建立目录并包含中文清单。
- 自动控制程序的调用顺序与字段说明见 `docs/agent-control-guide.md`。

本文用于给后续模型 / 开发者快速接手 AI2MHrig 项目。当前项目目标已经从“单次视频转 MetaHuman 动画”升级为一个完整的 **MetaHuman 动作素材生产流水线 + 资产管理系统**。

---

## 1. 产品定位

AI2MHrig 最终应沉淀为一个本地优先的 **MetaHuman Motion Asset Studio**：

- 可以从图片 + Prompt 调用外部 AI 视频平台生成动态视频素材。
- 也可以直接上传用户拍摄 / AI 已生成的人物动态视频。
- 可以给每条视频填写动作名、动作类型、标签、情绪、强度、用途等元信息。
- 可以从素材库中批量筛选视频，选择进入 UE 5.8 MetaHuman Animator 转换阶段。
- 可以产出 Face / Body / Face+Body 三类 MetaHuman 动画资产。
- 可以管理、筛选、打标、评分、废弃、推荐所有生成的骨骼动画资产。
- 最终服务于 AI 数字人：自然语言对话时，AI 可以根据意图、情绪、关键词、状态规则自动选择合适动作 / 表情资产。

核心理念：

```text
素材生产 ≠ 立即转换
转换任务 ≠ 最终资产
最终资产必须可检索、可打标、可复用、可被 AI 规则调用
```

---

## 2. 三阶段流水线

### 阶段 1：动态视频素材采集 / 生成

该阶段只负责“获得候选视频素材”，不自动进入 UE 转换。用户需要在素材库中筛选后再批量创建转换任务。

#### 1.1 输入方式 A：图片上传 + 外部 AI 视频生成

用户输入：

- 参考图片
- Prompt
- Negative Prompt
- 动作名称
- 动作标签
- 动作类型
- 视频时长
- 分辨率 / 比例
- 镜头约束
- 平台选择

计划接入 Provider：

- Jimeng / 即梦
- LibTV
- 后续可扩展：可灵、Runway、Pika、ComfyUI、本地模型等

用户给出的 CLI 安装命令：

```bash
curl -s https://jimeng.jianying.com/cli | bash
```

用户也说明 LibTV 当前给出的命令同样是：

```bash
curl -s https://jimeng.jianying.com/cli | bash
```

注意：这里应先保留为“Provider 配置项”，不要在每次任务中执行 `curl | bash`。CLI 安装、登录、版本检测应是环境准备 / 设置页中的显式动作；生成任务只调用已安装好的 CLI。

建议 Provider 配置结构：

```json
{
  "id": "jimeng",
  "name": "即梦 Jimeng",
  "cliPath": "jimeng",
  "installCommand": "curl -s https://jimeng.jianying.com/cli | bash",
  "generateCommandTemplate": "jimeng generate --image {image} --prompt \"{prompt}\" --output {output}",
  "enabled": true
}
```

LibTV 同理，但需要后续确认真实 CLI 路径、参数、登录方式和输出文件格式。

#### 1.2 输入方式 B：用户手动上传视频

用户可以直接上传：

- 拍摄的人物动作视频
- 表情视频
- 全身动作视频
- AI 平台外部生成的视频
- Live Link / 手机录制素材

上传时需要填写或批量填写：

- 动作名
- 标签
- 动作类型：表情 / 身体 / 手势 / 全身 / 口型 / 情绪 / 复合动作
- 情绪：开心 / 思考 / 严肃 / 惊讶 / 生气 / 中性等
- 强度：low / medium / high
- 适用场景：开场 / 对话中 / 讲解 / 强调 / 结束 / 等待
- 备注

#### 1.3 阶段 1 产物：SourceVideoAsset

建议数据结构：

```ts
interface SourceVideoAsset {
  id: string;
  name: string;
  sourceType: "upload" | "ai_generated";
  provider?: "jimeng" | "libtv" | "manual";
  videoPath: string;
  thumbnailPath?: string;
  referenceImagePath?: string;
  prompt?: string;
  negativePrompt?: string;
  actionName: string;
  actionCategory: string;
  tags: string[];
  emotion?: string;
  intensity?: "low" | "medium" | "high";
  usageTags: string[];
  status: "draft" | "ready" | "generated" | "uploaded" | "converted" | "failed" | "rejected";
  metadata?: {
    width?: number;
    height?: number;
    fps?: number;
    duration?: number;
    frameCount?: number;
  };
  createdAt: string;
  updatedAt: string;
}
```

---

### 阶段 2：UE 5.8 视频转 MetaHuman 动画资产

阶段 2 从阶段 1 的素材库中批量选择视频开始。

用户流程：

```text
素材库筛选视频 -> 勾选多条 -> 创建转换批次 -> 选择转换类型 -> UE 5.8 批量转换 -> 回写资产结果
```

转换类型：

- `face`：面部表情 / 头部运动
- `body`：身体动作
- `face_body`：身体 + 面部完整表演

可以一次选择多个类型，例如同一条视频同时导出 Face、Body、Face+Body 三个版本。

#### 2.1 ConversionBatch

```ts
interface ConversionBatch {
  id: string;
  name: string;
  sourceVideoIds: string[];
  exportTypes: Array<"face" | "body" | "face_body">;
  status: "queued" | "running" | "completed" | "partial_failed" | "failed" | "cancelled";
  createdAt: string;
  updatedAt: string;
}
```

#### 2.2 ConversionJob

```ts
interface ConversionJob {
  id: string;
  batchId: string;
  sourceVideoId: string;
  exportType: "face" | "body" | "face_body";
  status: "queued" | "running" | "completed" | "failed" | "cancelled";
  progress: number;
  logs: string[];
  uePerformanceAssetPath?: string;
  ueAnimSequencePath?: string;
  fbxPath?: string;
  error?: string;
  createdAt: string;
  updatedAt: string;
}
```

#### 2.3 已验证的 Face 转换路径

当前已经在本机完成 Face 流程验证：

- 输入视频：`D:\VSC\AI2MH\1.mp4`
- UE 5.8 项目：`D:\UE5\metahuman\digitaltest\CC5_HS3\AI2HM\ai2hmFACE\ai2hmFACE.uproject`
- UE 5.8 Editor：`C:\Program Files\Epic Games\UE_5.8\Engine\Binaries\Win64\UnrealEditor-Cmd.exe`
- UE 5.6 目标项目：`C:\UE5matehuman\5.6CC5toMH\CC5MHdemo1\CC5MHdemo1.uproject`
- 5.6 目标 Sequence：`/Game/CinematicStudio/CinematicStudio_Sequence`
- 5.6 目标 Face Binding：`BP_MHcchead3_Face`

验证步骤：

1. `ffmpeg` 从 mp4 抽帧到 jpg 序列。
2. UE 5.8 创建 `ImgMediaSource`。
3. UE 5.8 创建 `FootageCaptureData`。
4. UE 5.8 创建 `MetaHumanPerformance`，设置：
   - `input_type = MONO_FOOTAGE`
   - `face_tracking = True`
   - `body_tracking = False`
5. 执行 `start_pipeline()`。
6. 导出 `AnimSequence`。
7. 导出 FBX：`D:\VSC\AI2MH\AS_AI2MH_1_Face_Compat.fbx`
8. 导入 UE 5.6 项目。
9. 应用到 `/Game/CinematicStudio/CinematicStudio_Sequence` 的 `BP_MHcchead3_Face` 轨道。

成功结果：

- UE 5.8 Performance：`/Game/AI2MH_Output/PERF_AI2MH_1`
- UE 5.8 AnimSequence：`/Game/AI2MH_Output/AS_AI2MH_1_Face_Compat`
- UE 5.6 导入 AnimSequence：`/Game/AI2MH_Output/AS_AI2MH_1_Face_Compat`
- UE 5.6 Sequence 已保存并绑定到 Face 轨道。

当前验证脚本位置（临时验证项目，不一定在本仓库内）：

```text
D:\VSC\AI2MH\process_final_58.py
D:\VSC\AI2MH\reexport_58.py
D:\VSC\AI2MH\import_56.py
D:\VSC\AI2MH\apply_to_56.py
```

后续应将这些能力沉淀为本仓库后端的 `conversion_service` 和 `ue/script_builder`。

---

### 阶段 3：MotionAsset 动作资产库管理

阶段 3 是最终资产沉淀层。每个转换成功的动作都注册为一个 MotionAsset。

#### 3.1 MotionAsset 数据结构

```ts
interface MotionAsset {
  id: string;
  sourceVideoId: string;
  conversionJobId: string;
  name: string;
  type: "face" | "body" | "face_body";
  fbxPath: string;
  ueAnimSequencePath?: string;
  uePerformancePath?: string;
  thumbnailPath?: string;
  previewVideoPath?: string;
  tags: string[];
  emotionTags: string[];
  actionTags: string[];
  usageTags: string[];
  intensity: "low" | "medium" | "high";
  duration: number;
  frameRate: number;
  qualityScore?: number;
  aiDescription?: string;
  status: "active" | "recommended" | "draft" | "rejected" | "archived";
  triggerRules: string[];
  createdAt: string;
  updatedAt: string;
}
```

#### 3.2 资产库功能

需要支持：

- 表格视图
- 卡片视图
- 视频预览
- 标签筛选
- 类型筛选
- 情绪筛选
- 强度筛选
- 使用场景筛选
- 搜索动作名
- 批量编辑标签
- 批量导出
- 批量废弃 / 恢复
- 查看源视频
- 查看转换日志
- 打开 FBX 所在目录
- 打开 UE 资产路径
- 标记推荐动作
- 质量评分

---

## 3. AI 数字人动作选择规则

系统最终需要为 AI 数字人提供动作选择能力。

### 3.1 MotionRule

```ts
interface MotionRule {
  id: string;
  name: string;
  intent: string;       // greeting / explain / reject / emphasize / idle 等
  emotion: string;      // happy / neutral / thinking / angry / surprised 等
  keywords: string[];
  assetIds: string[];
  priority: number;
  cooldownSeconds: number;
  compatibleStates: string[]; // idle / speaking / listening 等
  enabled: boolean;
}
```

### 3.2 后续动作选择 API

未来可以提供：

```http
POST /api/motion/select
```

输入：

```json
{
  "text": "你好，很高兴见到你",
  "intent": "greeting",
  "emotion": "happy",
  "speaking": true
}
```

输出：

```json
{
  "faceAsset": "D:/.../face_smile_medium.fbx",
  "bodyAsset": "D:/.../body_wave_light.fbx",
  "reason": "matched greeting + happy + medium intensity"
}
```

---

## 4. UI / UX 技术方向

用户已明确：UI 不需要固定遵循 Fluent Design，应以项目效率、信息密度和流程清晰为优先。

推荐 UI 技术路线：

- React + Vite + TypeScript
- Tailwind CSS
- shadcn/ui（基于 Radix UI，适合高质量暗色工具台）
- TanStack Table（资产库、素材库、任务队列的批量筛选和表格）
- React Flow / xyflow（可选，用于 Pipeline 总览图）
- Lucide React Icons

界面风格建议：

- 深色模式为主
- 工具型 / 资产管理型布局
- 左侧导航
- 顶部全局搜索 / 队列状态
- 中间高密度列表 / 卡片
- 右侧详情 Inspector
- 批量操作栏
- 标签和状态 Badge
- 任务日志抽屉
- 表格 / 网格视图切换

参考方向：

```text
Runway / ComfyUI Manager / Linear / Vercel Dashboard / Blender Asset Browser
```

---

## 5. 推荐页面结构

```text
AI2MHrig Studio
├─ Dashboard
├─ Stage 1 素材采集
│  ├─ AI 图生视频
│  └─ 手动上传视频
├─ Source Videos 素材库
├─ Stage 2 转换队列
├─ Stage 3 动作资产库
├─ AI 动作规则库
└─ Settings
```

### 5.1 Dashboard

展示：

- 今日新增素材
- 待转换视频
- 转换中任务
- 转换失败数
- MotionAsset 总量
- 最近任务
- 快捷入口
- Pipeline 总览图

### 5.2 Stage 1 素材采集

#### AI 图生视频

左侧输入：

- 参考图上传
- Provider：Jimeng / LibTV
- Prompt
- Negative Prompt
- 动作名
- 标签
- 时长 / 分辨率 / 比例
- 生成按钮

右侧：

- 生成任务列表
- 生成日志
- 结果视频
- 注册到素材库

#### 手动上传视频

- 支持批量拖拽上传
- 自动读取视频元数据
- 自动生成缩略图
- 填写动作名 / 标签 / 情绪 / 强度 / 用途
- 批量应用标签
- 保存到 Source Videos

### 5.3 Source Videos 素材库

用于连接阶段 1 和阶段 2。

功能：

- 表格 / 网格切换
- 多选
- 标签筛选
- 来源筛选
- 状态筛选
- 是否已转换筛选
- 批量创建转换批次

### 5.4 转换队列

功能：

- 批次列表
- 批次详情
- 每个视频的 Face / Body / Face+Body 状态
- 日志
- 重试失败项
- 暂停 / 继续 / 取消

### 5.5 动作资产库

功能：

- 高密度资产表格
- 卡片预览
- 标签筛选
- 类型筛选
- 右侧详情面板
- 批量打标
- 质量评分
- 推荐 / 废弃
- 打开 FBX 路径
- 查看 UE 资产路径

### 5.6 AI 动作规则库

功能：

- 规则列表
- 规则编辑
- intent / emotion / keywords / priority / cooldown
- 绑定 MotionAsset
- 测试输入文本并返回匹配动作

---

## 6. 后端技术路径

当前仓库已有：

- `apps/web`：React + Vite + TypeScript
- `apps/server`：Express + TypeScript
- `packages/shared`
- Mock 视频生成 adapter
- Jimeng adapter 框架

下一步建议保留当前 monorepo 结构，升级为：

```text
apps/server/src/
  adapters/
    jimengAdapter.ts
    libtvAdapter.ts
    mockAdapter.ts
  db/
    schema.ts
    client.ts
  services/
    mediaService.ts
    generationService.ts
    conversionService.ts
    assetService.ts
    ruleService.ts
  ue/
    scriptBuilder.ts
    ue58Runner.ts
    ue56Runner.ts
  routes/
    sourceVideos.ts
    generation.ts
    conversion.ts
    motionAssets.ts
    rules.ts
    config.ts
```

数据库建议：

- 第一阶段：SQLite
- ORM：Prisma / Drizzle / SQLite 原生都可
- 如果继续 TypeScript monorepo，推荐 Drizzle 或 Prisma

数据表：

```text
source_videos
generation_jobs
conversion_batches
conversion_jobs
motion_assets
motion_rules
providers
app_config
```

---

## 7. 当前阶段进展

### 已完成 / 已存在

仓库内已有 MVP 0.1 基础框架：

- Monorepo 工作区
- React + Vite + TypeScript 前端
- Express + TypeScript 后端
- 图片上传与本地存储
- 任务状态保存和轮询
- Mock 视频生成 adapter
- Jimeng CLI adapter 框架
- UE 阶段预留文档

仓库外已完成关键 UE Face 流程实机验证：

- 普通 mp4 视频 -> UE 5.8 MetaHumanPerformance
- 生成 Face AnimSequence
- 导出 FBX
- 导入 UE 5.6
- 应用到目标 MetaHuman Face 轨道

这说明阶段 2 的 Face 自动化路径已经具备可落地基础。

### 尚未完成

- SourceVideoAsset 长期资产库
- SQLite 数据库
- 素材库批量筛选
- ConversionBatch / ConversionJob 批量转换模型
- MotionAsset 动作资产库
- AI 规则库
- Jimeng / LibTV 真实 CLI 参数验证
- Body / Face+Body 稳定转换验证
- 把仓库外 UE Python 验证脚本沉淀进 `apps/server/src/ue/`

---

## 8. 下一步推荐执行顺序

### Milestone 1：框架升级为三阶段工作台

目标：先把“素材采集、素材库、转换队列、动作资产库、规则库”的页面和数据模型搭出来。

任务：

1. 引入 SQLite。
2. 创建数据表：`source_videos`、`conversion_batches`、`conversion_jobs`、`motion_assets`、`motion_rules`。
3. 重构前端为多页面工作台。
4. 手动上传视频进入 Source Videos。
5. 支持动作名 / 标签 / 情绪 / 强度 / 用途元信息。
6. Source Videos 支持筛选和多选。
7. 多选视频创建 ConversionBatch。

验收：

```text
上传/生成视频 -> 进入素材库 -> 筛选/批量选择 -> 创建转换批次
```

此阶段可以不真正跑 UE。

### Milestone 2：接入已验证的 Face 转换

目标：从 ConversionBatch 调用 UE 5.8 Face 转换，并生成 MotionAsset。

任务：

1. 将 `D:\VSC\AI2MH` 中已验证脚本参数化。
2. 实现 `ue58Runner`。
3. 实现 `conversionService`。
4. 转换完成后写入 `motion_assets`。
5. 动作资产库展示 Face 结果。

验收：

```text
SourceVideo -> ConversionBatch(face) -> UE5.8 -> FBX -> MotionAsset
```

### Milestone 3：扩展 Body / Face+Body

目标：验证并接入 UE 5.8 Body Tracker。

任务：

1. 用全身动作视频测试 `body_tracking=True`。
2. 记录失败原因和限制。
3. 将失败日志写入 ConversionJob。
4. 支持重试。

### Milestone 4：接入 Jimeng / LibTV Provider

目标：真正从图片生成视频，并注册到 Source Videos。

任务：

1. Provider 设置页。
2. CLI 检测：安装状态、版本、登录状态。
3. Jimeng 真实命令适配。
4. LibTV 真实命令适配。
5. 生成视频后自动注册 SourceVideoAsset。

### Milestone 5：AI 动作规则选择器

目标：让数字人系统根据对话选择动作。

任务：

1. MotionRule CRUD。
2. 规则测试面板。
3. `/api/motion/select`。
4. 根据 intent / emotion / keywords / state 返回推荐动作。

---

## 9. 重要技术风险

1. **Body / Face+Body 未验证稳定性**  
   Face 已验证；Body 依赖 UE 5.8 MonoFootage Body Tracker、视频构图和插件可用性。

2. **AI 视频质量影响动作质量**  
   镜头切换、身体遮挡、角色漂移、手脚出画都会显著影响转换。

3. **面部和身体视频规格不同**  
   面部适合近景；身体适合全身固定镜头。产品上应允许同一动作生成两条不同规格视频。

4. **CLI 不应在任务中安装**  
   `curl | bash` 必须作为环境准备或设置页中的显式操作，不应在自动任务中反复执行。

5. **长期资产管理必须数据库化**  
   内存任务字典或 JSON 文件不适合未来资产管理，应尽快引入 SQLite。

---

## 10. 当前交接结论

后续模型接手时，不建议继续把项目做成单页转换器。正确方向是：

```text
三阶段工作台 + SQLite 资产库 + 批量转换队列 + MotionAsset 管理 + AI 动作选择规则
```

优先做 Milestone 1，把信息架构和数据模型搭稳；再把已经验证成功的 Face 转换流程接入为 Milestone 2。
