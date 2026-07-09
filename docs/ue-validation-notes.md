# UE5.8 阶段预留说明

> 最新 UE Face 自动化验证结果已记录在：[当前需求规划、阶段进展与交接](current-plan-and-handoff.md)。Face 流程已经在本机通过 UE 5.8 MetaHumanPerformance -> FBX -> UE 5.6 Sequencer 应用链路验证。

第一阶段只保证图片上传到 AI 视频生成可用。UE 相关流程暂时作为框架预留，不在 MVP 0.1 中强行实现。

## 阶段二：UE5.8 手动验证

目标：确认生成视频能否在 UE5.8 中转换为 MetaHuman 可用资产。

需要记录：

- 使用的视频文件路径
- UE 引擎版本
- UE 项目路径
- 必要插件
- 面部流程操作步骤
- 身体流程操作步骤
- 输出资产类型
- 输出资产路径
- 失败原因和限制

## 阶段三：UE 自动化桥接

阶段二验证成功后，再实现自动化入口：

- Unreal Python
- Editor Utility Widget / Blueprint
- Commandlet
- 自定义 UE 插件
- `UnrealEditor.exe -ExecutePythonScript=...`

后端任务结构中已经预留：

```json
{
  "ueTargetFolder": "/Game/AI2MH/Generated/{jobId}",
  "faceAssets": [],
  "bodyAssets": [],
  "sequenceAssets": []
}
```

后续只需要在 UE 自动化完成后回写这些字段。
