# AI2MHrig 需求与规划

> 最新完整交接版请优先阅读：[当前需求规划、阶段进展与交接](current-plan-and-handoff.md)。该文档记录了 2026-07-09 更新后的三阶段工作流、资产管理目标、UE Face 流程实机验证进展和后续技术路径。

## 1. 背景

AI2MHrig 目标是搭建一个从 AI 视频生成到 UE5 MetaHuman 动画资产生产的本地工作流。用户通过 Web 前端上传参考图片并填写生成需求，系统调用本地生图/生视频 CLI 生成视频，再将视频桥接到 Unreal Engine 5.8 的视频转动画能力，最终生成 MetaHuman 可用的面部动画资产和全身动作骨骼资产。

当前计划接入的 AI 视频 CLI 安装方式为：

```bash
curl -s https://jimeng.jianying.com/cli | bash
```

正式工程中不建议每次任务运行时重复执行安装命令，而应在环境准备阶段安装一次 CLI，后端任务只调用已安装好的命令，并记录 CLI 版本、鉴权方式和输出目录。

## 2. 总体目标

建立一条可视化、可追踪、可逐步自动化的生产流程：

```text
用户上传图片和填写参数
  -> 后端创建任务
  -> 调用即梦 CLI 生成视频
  -> 保存视频和任务状态
  -> 将视频送入 UE5.8 转换流程
  -> 生成 MetaHuman 面部 / 身体动画资产
  -> 导入指定 UE 项目目录
  -> 前端展示视频和资产路径
```

## 3. 用户工作流

1. 用户打开 Web 页面。
2. 上传一张参考图片。
3. 输入视频生成需求，例如人物、动作、表情、镜头、风格、时长、分辨率等。
4. 选择输出类型：
   - 仅面部驱动
   - 仅全身动作
   - 面部 + 全身动作
5. 提交生成任务。
6. 前端显示任务状态：
   - pending：排队中
   - generating_video：生成 AI 视频中
   - video_ready：视频已生成
   - converting_ue：UE 转换中
   - completed：完成
   - failed：失败
7. 用户预览生成视频。
8. 用户查看 UE 资产输出路径。

## 4. 功能需求

### 4.1 Web 前端

前端第一版应包含：

- 图片上传控件
- 参数表单
  - 正向提示词
  - 负向提示词
  - 人物描述
  - 动作描述
  - 表情描述
  - 镜头描述
  - 场景/风格描述
  - 视频时长
  - 分辨率
  - seed / 随机种子
  - 输出类型：面部、身体、两者
- 任务提交按钮
- 任务列表
- 任务详情页
- 生成视频预览
- UE 资产路径展示
- 错误信息展示

建议前端技术栈：

- React
- Vite
- TypeScript
- Tailwind CSS 或 shadcn-ui

### 4.2 后端任务编排

后端负责：

- 接收上传图片和参数
- 创建唯一 Job ID
- 保存输入文件和任务元数据
- 调用即梦 CLI
- 捕获 stdout、stderr、退出码和错误信息
- 查找或登记视频输出路径
- 调用 UE 自动化层
- 维护任务状态
- 向前端提供查询 API

第一版可使用本地文件系统 + JSON 文件保存任务状态，后续再迁移到 SQLite。

建议任务数据结构：

```json
{
  "jobId": "20260707-001",
  "status": "video_ready",
  "createdAt": "2026-07-07T10:00:00+08:00",
  "input": {
    "imagePath": "storage/uploads/20260707-001/input.png",
    "prompt": "full body character, fixed camera, clean background",
    "negativePrompt": "camera cut, motion blur, occluded hands",
    "duration": 5,
    "resolution": "1080p",
    "outputMode": "face_and_body"
  },
  "outputs": {
    "videoPath": "storage/videos/20260707-001/output.mp4",
    "ueTargetFolder": "/Game/AI2MH/Generated/20260707-001",
    "faceAssets": [],
    "bodyAssets": [],
    "sequenceAssets": []
  },
  "error": null
}
```

### 4.3 即梦 CLI 接入

需要验证并封装以下能力：

- CLI 是否支持图片作为输入
- CLI 是否支持 prompt 参数
- CLI 是否支持负向 prompt
- CLI 是否支持指定时长、比例、分辨率、风格、seed
- CLI 是否支持指定输出目录
- CLI 是否能返回任务 ID 或输出文件路径
- CLI 登录态是否稳定
- CLI 在 Windows、Git Bash、WSL 中的兼容性
- 是否有并发限制或频率限制

后端中应将即梦调用做成独立 adapter，不要把 CLI 命令散落在业务代码中。

示例抽象：

```text
server/src/adapters/jimeng.ts
  generateVideo(input): Promise<VideoGenerationResult>
```

### 4.4 UE 自动化层

UE 自动化层目标：

- 接收视频路径、Job ID、目标项目路径和目标 Content 文件夹
- 启动 Unreal Editor 或调用已打开的 Editor 工具
- 导入源视频
- 执行视频转动画流程
- 保存面部动画资产
- 保存全身动作资产
- 返回生成资产路径

可能使用的实现方式：

- Unreal Python
- Editor Utility Widget
- Editor Utility Blueprint
- Commandlet
- 自定义 UE 插件
- `UnrealEditor.exe -ExecutePythonScript=...`

需要注意：UE 自动化必须在手动验证流程可行之后再做，不应在 MVP 0.1 阶段强行实现。

## 5. 资产规划

建议所有任务输出按 Job ID 隔离：

```text
/Game/AI2MH/Generated/{JobId}/
  Source/
  Video/
  Face/
  Body/
  Sequences/
  Preview/
```

### 5.1 面部资产

面部流程可能输出：

- Face Animation Sequence
- Control Rig 曲线
- Level Sequence
- MetaHuman Animator Performance 相关资产
- 其他 UE5.8 专用资产类型

具体类型需要以 UE5.8 实机验证为准。

### 5.2 身体资产

身体流程可能输出：

- Animation Sequence
- IK Retargeter 输出动画
- Control Rig 动画
- Level Sequence
- 中间骨架动画资产

全身动作从普通 AI 视频生成骨骼资产的风险更高，需要重点验证。

## 6. 视频生成规范

为了提高后续视频转动画质量，生成视频应尽量受控。

### 6.1 面部视频建议

- 正脸或接近正脸
- 面部清晰
- 嘴部无遮挡
- 光照稳定
- 表情变化明确
- 镜头稳定
- 不要频繁切镜头

Prompt 可增加类似约束：

```text
close-up face, front view, stable camera, clear mouth, even lighting, no camera cuts
```

### 6.2 全身动作视频建议

- 全身可见
- 手脚不要出画
- 四肢无遮挡
- 固定镜头
- 背景干净
- 不要快速剪辑
- 不要多角色
- 动作连续

Prompt 可增加类似约束：

```text
single full-body character, fixed camera, clean background, visible hands and feet, no camera cuts, stable lighting
```

## 7. 风险与问题

### 7.1 UE5.8 能力边界

需要验证：

- 是否支持普通视频输入
- 是否支持全身动作提取
- 是否支持面部动画提取
- 是否可以批处理
- 是否可以通过 Python 或 Commandlet 自动化
- 输出资产类型是什么
- 是否能直接适配 MetaHuman Skeleton
- 是否需要 MetaHuman Identity、iPhone 数据、深度数据或特定 capture 格式

### 7.2 AI 视频质量

AI 视频可能造成：

- 身体比例漂移
- 手指错误
- 手脚遮挡
- 动作不连续
- 背景干扰
- 镜头切换
- 面部细节不稳定
- 嘴型不清楚

这些都会影响后续动作捕捉质量。

### 7.3 面部和身体不宜强行共用一条视频

面部和身体对镜头的要求冲突：

- 面部需要近景和脸部细节
- 身体需要全身可见和动作连续

因此建议产品层面支持分别生成：

- 面部驱动视频
- 全身动作视频

如果用户选择“面部 + 全身动作”，系统可以生成两条不同规格的视频。

### 7.4 CLI 环境问题

需要避免任务运行时重复安装 CLI。建议将 CLI 安装、登录、版本检查作为环境准备步骤。

## 8. MVP 阶段规划

### MVP 0.1：Web 视频生成器

目标：不接 UE，打通从前端到视频的完整链路。

范围：

- 初始化项目结构
- React 前端
- 后端 API
- 图片上传
- 参数表单
- Job ID 和任务状态
- 即梦 CLI adapter
- 视频结果保存
- 前端预览视频

验收标准：

- 可以从网页上传图片
- 可以填写 prompt 和参数
- 后端能创建任务
- 后端能调用即梦 CLI
- 视频能保存到本地
- 前端能看到视频结果和任务状态

### MVP 0.2：UE 手动验证

目标：确认 UE5.8 视频转 MetaHuman 动画流程是否可行。

范围：

- 使用 MVP 0.1 生成的视频作为输入
- 手动在 UE5.8 中测试面部转换
- 手动在 UE5.8 中测试全身动作转换
- 记录输出资产类型和路径
- 记录必要插件、设置和操作步骤

验收标准：

- 至少有一条面部视频成功生成可用面部资产
- 至少有一条全身视频完成可评估的动作资产输出，或明确需要替代方案
- 明确 UE 自动化入口

### MVP 0.3：UE 自动化桥接

目标：把验证通过的 UE 步骤脚本化。

范围：

- UE Python / Editor Utility 脚本
- 从后端调用 UE
- 自动导入视频
- 自动保存输出资产
- 将资产路径回写任务状态

验收标准：

- 后端可以触发 UE 转换
- 任务完成后能得到 UE 资产路径
- 失败时能回传错误日志

### MVP 1.0：端到端生成 MetaHuman 动画资产

目标：Web 一键生成 AI 视频并产出 MetaHuman 可用动画资产。

范围：

- 完整任务状态机
- 面部 / 身体双流程
- 资产路径规范
- 错误恢复
- 基础日志面板
- 配置页：CLI 路径、UE 项目路径、UE 引擎路径、目标 Content 文件夹

验收标准：

- 用户无需离开 Web 页面即可完成从图片到 UE 资产的流程
- 资产输出到指定 UE 项目目录
- 面部和身体输出可分别管理

## 9. 初始项目结构建议

```text
AI2MHrig/
  README.md
  docs/
    requirements-and-roadmap.md
    ue-validation-notes.md
    jimeng-cli-notes.md
  apps/
    web/
    server/
  packages/
    shared/
  storage/
    uploads/
    videos/
    jobs/
    exports/
  ue/
    scripts/
    plugins/
```

## 10. 配置项建议

后续应提供配置文件，例如：

```json
{
  "jimeng": {
    "cliPath": "jimeng",
    "shell": "bash"
  },
  "unreal": {
    "enginePath": "D:/UE5/UE_5.8",
    "editorExe": "D:/UE5/UE_5.8/Engine/Binaries/Win64/UnrealEditor.exe",
    "projectPath": "C:/UE5matehuman/5.6CC5toMH/CC5MHdemo1/CC5MHdemo1.uproject",
    "targetContentFolder": "/Game/AI2MH/Generated"
  },
  "storage": {
    "root": "storage"
  }
}
```

注意：上面的 UE 路径仅为示例或后续配置项，不代表所有环境都已验证。

## 11. 近期可执行任务

1. 初始化 monorepo 项目结构。
2. 建立 React + Vite 前端。
3. 建立后端 API 服务。
4. 实现图片上传和任务创建。
5. 实现本地任务状态存储。
6. 调研并封装即梦 CLI 参数。
7. 完成 AI 视频生成与前端预览。
8. 记录 UE5.8 手动验证流程。
9. 根据验证结果实现 UE 自动化脚本。

## 12. 暂缓事项

以下内容等 MVP 0.1 和 UE 验证完成后再做：

- 用户系统
- 云部署
- 多租户权限
- 大规模并发任务
- 多视频模型统一抽象
- 完整资产版本管理
- 全自动 MetaHuman 表演系统
- 生产级队列和分布式 worker
