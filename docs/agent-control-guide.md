# AI2MHrig 自动控制程序接入说明

更新时间：2026-07-15

本文说明如何让另一个模型或自动控制程序调用 AI2MHrig，完成“人物图片 -> AI 视频 -> 视频打标 -> UE 骨骼转换 -> 骨骼下载”。自动控制程序下文简称 Agent，也就是可以根据目标自动调用接口的程序。

## 1. 服务地址与基本原则

- 本机默认地址：`http://127.0.0.1:8790`
- 局域网示例地址：`http://10.122.85.96:8790`
- 所有数据接口都以 `/api` 开头。
- 图片、视频、骨骼文件保存在运行服务的电脑上。其他同事可以预览和下载，但“打开本地目录”只会在服务器电脑上打开资源管理器。
- 未经用户确认，不要自动提交即梦或 LibTV 付费生成任务。

## 2. 贯穿流程的三个分类字段

每张人物图片、每条视频和每个骨骼资产都使用以下字段：

| 接口字段 | 中文含义 | 使用方法 |
| --- | --- | --- |
| `characterId` | 角色归档编号 | 同一个角色始终使用相同编号，避免同名角色混在一起 |
| `characterName` | 角色名称 | 界面显示的中文名称，例如“林晓” |
| `stateTag` | 情绪或状态分类 | 例如“思考”“中性待机”“开心回应” |

从人物镜头图库进入视频生成时，系统会自动把角色编号和名称写入视频任务。视频进入 UE 转换后，生成的面部或身体骨骼会继续继承这三个字段。

## 3. 推荐调用顺序

### 第一步：读取或创建人物图片

- 读取图库：`GET /api/reference-images`
- 上传图片：`POST /api/reference-images/upload`，使用表单文件字段 `image`
- 从服务器本地路径导入：`POST /api/reference-images/import`
- 调用 LibTV 生图：`POST /api/reference-images/generate`
- 修改角色归档：`PATCH /api/reference-images/{图片编号}`

创建时至少填写 `name`、`characterName`。如果不填写 `characterId`，系统会用图片编号作为角色归档编号。同一次批量生图应主动传入相同的 `characterId`。

### 第二步：生成视频

调用 `POST /api/jobs`，请求类型是带文件的表单；图片字段名为 `image`。常用字段：

| 字段 | 中文含义 |
| --- | --- |
| `provider` | 生成平台，可用 `jimeng` 即梦、`libtv` 或 `mock` 测试模式 |
| `modelName` | 模型名称 |
| `prompt` | 正向提示词，也就是希望视频出现什么 |
| `negativePrompt` | 排除提示词，也就是不希望出现什么 |
| `duration` | 视频时长，单位为秒 |
| `resolution` | 清晰度，例如 `720p` |
| `aspectRatio` | 画面比例，例如 `1:1` |
| `outputMode` | 驱动范围：`face` 面部、`body` 身体、`face_and_body` 面部和身体 |
| `characterId` | 从输入图片继承的角色归档编号 |
| `characterName` | 从输入图片继承的角色名称 |
| `referenceImageId` | 输入图片在图库里的编号 |
| `stateTag` | 本次动作的状态分类，例如“思考” |

接口返回 `jobId`，也就是任务编号。用 `GET /api/jobs/{任务编号}` 查询状态，直到 `video_ready` 表示视频完成，`failed` 表示失败。完成的视频会自动进入源视频素材库。

### 第三步：视频打标和筛选

- 读取视频：`GET /api/source-videos`
- 修改打标：`PATCH /api/source-videos/{视频编号}`
- 上传本地视频：`POST /api/source-videos/upload`
- 导入服务器本地视频：`POST /api/source-videos/import`

建议在转换前确认 `characterId`、`characterName`、`stateTag`、`actionName`、`emotion` 和 `actionCategory`。其中 `actionCategory` 是动作类型，常用值为 `face` 面部、`body` 身体、`face_body` 面部和身体。

### 第四步：转换 UE 骨骼

调用 `POST /api/conversions`：

```json
{
  "sourceVideoId": "源视频编号",
  "mode": "face",
  "faceMotionMode": "face_only",
  "actionName": "思考时轻微眨眼",
  "actionEnglishName": "Thinking Soft Blink",
  "actionDescription": "保持头颈稳定的思考表情。",
  "bodyHeight": 170,
  "enableFootLocking": true
}
```

`faceMotionMode` 是面部融合方式：`face_only` 表示只保留面部并锁定头颈，`face_with_neck` 表示保留面部和头颈运动。返回的 `id` 是转换任务编号。用 `GET /api/conversions/{任务编号}` 查询，直到 `completed` 或 `failed`。

转换服务会使用 `.env` 的 `UE58_TARGET_FRAME_RATE`（默认 `30`）统一抽帧和解算。这里的“帧率”就是每秒包含多少张画面；不要把它改成与目标 MetaHuman 工程不同的数值，否则动画在导入 UE 时可能出现“长度落在子帧”而无法导入。

### 第五步：读取和批量下载骨骼

- 读取动作资产：`GET /api/motion-assets`
- 下载单个骨骼：访问资产返回值中的 `fileUrl`
- 打开服务器本地目录：`POST /api/motion-assets/{资产编号}/open-folder`
- 批量下载：`POST /api/motion-assets/batch-download`

批量下载请求：

```json
{
  "assetIds": ["骨骼资产编号1", "骨骼资产编号2"]
}
```

返回一个 ZIP 压缩包。ZIP 是把多个文件打成一个下载文件的格式。压缩包会按“角色名称/状态分类”分文件夹，并附带中文 `资产清单.json`。

## 4. Agent 决策规则

1. 先读取资产列表，优先复用已有图片、视频和骨骼，避免重复消耗积分。
2. 任何付费生成前，向用户报告平台、模型、清晰度、时长、数量和预计消耗，并等待确认。
3. 同一角色的所有任务必须使用相同 `characterId`。
4. 每个动作必须填写明确的 `stateTag`，例如“思考”，不要只写“动作1”。
5. UE 转换应逐个创建任务并轮询状态；失败时读取任务的 `error` 和 `logs`，不要盲目重复提交。
6. 批量下载前先按 `characterId` 和 `stateTag` 筛选，再把符合条件的资产编号传给批量下载接口。

## 5. 当前能力边界

- 标准工作台和节点工作流共用同一份本地资产数据。
- 节点工作流方案当前保存在浏览器本地存储中，不是服务端多用户方案库。
- 即梦和 LibTV 的账户登录、额度和具体模型可用性由各自命令行工具决定。
- “打开本地目录”只对运行服务的 Windows 电脑有效；局域网同事应使用下载入口。
- UE 身体转换依赖本机 UE 版本、MetaHuman 插件和目标工程配置。

## 6. 提示词预设助手

视频生成页面右侧的“提示词预设助手”只做提示词预设管理。你可以直接说“我需要一个焦虑的提示词预设组，生成 10 条用于面部驱动的不同表现”。助手会按固定格式生成分类、动作、表情、驱动范围、正向提示词和排除内容，并自动保存到预设库。

在线模式默认读取 `.env` 中的 `PROMPT_AGENT_PROVIDER=openai`、`PROMPT_AGENT_MODEL=gpt-5.6-luna` 和 `OPENAI_API_KEY`。如账号可用其他模型，例如 GPT-5.2，可直接替换 `PROMPT_AGENT_MODEL`。

本地模型使用 OpenAI 兼容接口：将 `PROMPT_AGENT_PROVIDER` 改为 `local`，再填写 `PROMPT_AGENT_BASE_URL`、`PROMPT_AGENT_MODEL` 和 `PROMPT_AGENT_API_KEY`。密钥只保存在运行服务器的电脑环境变量中，不会发送到网页或局域网同事电脑。
