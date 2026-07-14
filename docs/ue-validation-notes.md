# UE 5.8 转换验证记录

## 当前结论

2026-07-13 已在本机完成 Web 到 UE 5.8 的自动化转换验证，不再是预留界面。

已跑通三种模式：

- 面部动作：普通正脸视频转面部骨骼动画。
- 身体动作：全身视频转身体骨骼动画。
- 面部 + 身体：同一视频分别导出面部和身体两份动画资产。

## 环境

- UE 5.8 程序：`C:\Program Files\Epic Games\UE_5.8\Engine\Binaries\Win64\UnrealEditor-Cmd.exe`
- 专用转换工程：`D:\UE5\metahuman\digitaltest\CC5_HS3\AI2HM\ai2hmFACE\ai2hmFACE.uproject`
- 身体动作插件：`MetaHuman Animator Markerless Motion Capture`
- 插件目录：`C:\Program Files\Epic Games\UE_5.8\Engine\Plugins\Marketplace\MetaHumanBodyTracker_5.8`
- 插件状态：已安装并在专用 UE 5.8 工程中启用

这里的“无标记动作捕捉”是指不穿动作捕捉服、只用普通视频识别身体和手部动作。

## 自动化流程

```text
源视频素材
  -> ffmpeg 视频拆帧
  -> UE 5.8 图片序列素材
  -> MetaHuman 解算记录
  -> 面部或身体动作分析
  -> UE 骨骼动画序列
  -> FBX 交换文件
  -> 回写 Web 转换任务
```

名词说明：

- `ffmpeg`：把视频拆成一张张连续图片的工具。
- MetaHuman 解算记录：UE 保存“视频如何被分析”的任务资产。
- 身体骨骼网格：带人物比例和骨骼绑定的身体模型资产。
- 骨骼结构：骨骼层级和骨骼名称的定义。
- UE 骨骼动画序列：UE 内可直接播放的逐帧骨骼动作。
- FBX：可以在不同三维软件和 UE 工程之间交换的动画文件。

## 真实验证结果

### 面部动作

- 素材：`即梦正脸眨眼待机循环`
- 任务：`conv_20260713100646_7fe75713`
- 帧数：242
- 结果：成功
- 面部动画：`/Game/AI2MHRig/Generated/conv_20260713100646_7fe75713/AS_conv_20260713100646_7fe75713_Face`
- 面部 FBX：`storage/exports/conversions/conv_20260713100646_7fe75713/conv_20260713100646_7fe75713_Face.fbx`

### 身体动作

- 素材：`自然蹲起`
- 任务：`conv_20260713104743_dd197e11`
- 帧数：97
- 结果：成功
- 身体骨骼网格：`/Game/AI2MHRig/Generated/conv_20260713104743_dd197e11/SK_conv_20260713104743_dd197e11_Body`
- 身体动画：`/Game/AI2MHRig/Generated/conv_20260713104743_dd197e11/AS_conv_20260713104743_dd197e11_Body`
- 身体 FBX：`storage/exports/conversions/conv_20260713104743_dd197e11/conv_20260713104743_dd197e11_Body.fbx`

### 面部 + 身体

- 素材：`讲解时轻微手势`
- 任务：`conv_20260713105604_14659a8f`
- 帧数：242
- 结果：成功
- 面部动画和面部 FBX：已生成
- 身体骨骼网格、身体动画和身体 FBX：已生成

## 已知提示

联合模式导出身体动画时，UE 日志出现过“名称为 root 的轨道已存在”提示。任务随后正常保存身体骨骼网格、动画序列和 FBX 文件，当前属于非阻断提示。后续在动作资产库阶段还需要增加动画预览和动作质量评分，确认脚底滑动、手部稳定性和骨骼轨迹质量。
