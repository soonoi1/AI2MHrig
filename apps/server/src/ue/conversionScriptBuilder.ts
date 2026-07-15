export interface UnrealConversionScriptParams {
  mode: 'face' | 'body' | 'face_and_body';
  faceMotionMode: 'face_only' | 'face_with_neck';
  framesDirectory: string;
  resultPath: string;
  scriptLogPath: string;
  targetFolder: string;
  assetToken: string;
  faceSkeletonPath: string;
  bodySkeletalMeshPath?: string;
  faceFbxPath: string;
  bodyFbxPath: string;
  frameRateNumerator: number;
  frameRateDenominator: number;
  frameCount: number;
  bodyHeight: number;
  enableFootLocking: boolean;
}

function pyString(value: string) {
  return JSON.stringify(value.replaceAll('\\', '/'));
}

function pyBoolean(value: boolean) {
  return value ? 'True' : 'False';
}

export function buildUnrealConversionScript(params: UnrealConversionScriptParams) {
  const wantsFace = params.mode !== 'body';
  const wantsBody = params.mode !== 'face';

  return `import json
import os
import traceback
import unreal

MODE = ${pyString(params.mode)}
FACE_MOTION_MODE = ${pyString(params.faceMotionMode)}
FRAMES_DIR = ${pyString(params.framesDirectory)}
RESULT_PATH = ${pyString(params.resultPath)}
SCRIPT_LOG_PATH = ${pyString(params.scriptLogPath)}
ASSET_DIR = ${pyString(params.targetFolder)}
TOKEN = ${pyString(params.assetToken)}
FACE_SKELETON_PATH = ${pyString(params.faceSkeletonPath)}
BODY_SKELETAL_MESH_PATH = ${pyString(params.bodySkeletalMeshPath ?? '')}
FACE_FBX_PATH = ${pyString(params.faceFbxPath)}
BODY_FBX_PATH = ${pyString(params.bodyFbxPath)}
FPS_NUMERATOR = ${params.frameRateNumerator}
FPS_DENOMINATOR = ${params.frameRateDenominator}
FRAME_COUNT = ${params.frameCount}
BODY_HEIGHT = ${params.bodyHeight}
ENABLE_FOOT_LOCKING = ${pyBoolean(params.enableFootLocking)}
WANTS_FACE = ${pyBoolean(wantsFace)}
WANTS_BODY = ${pyBoolean(wantsBody)}

result = {
    "success": False,
    "mode": MODE,
    "performanceAssetPath": None,
    "faceAnimationAssetPath": None,
    "bodySkeletalMeshAssetPath": None,
    "bodySkeletonAssetPath": None,
    "bodyAnimationAssetPath": None,
    "faceFbxPath": None,
    "bodyFbxPath": None,
    "bodyTrackerAvailable": False,
    "processedFrames": 0,
    "error": None,
}

os.makedirs(os.path.dirname(RESULT_PATH), exist_ok=True)
open(SCRIPT_LOG_PATH, "w", encoding="utf-8").close()

def log(message):
    text = str(message)
    unreal.log("AI2MHRIG: " + text)
    with open(SCRIPT_LOG_PATH, "a", encoding="utf-8") as handle:
        handle.write(text + "\\n")

def save(asset):
    if asset:
        unreal.EditorAssetLibrary.save_loaded_asset(asset)

def create_asset(name, asset_class, factory):
    object_path = "{0}/{1}.{1}".format(ASSET_DIR, name)
    existing = unreal.load_asset(object_path)
    if existing:
        log("复用已有资产：" + object_path)
        return existing
    asset = unreal.AssetToolsHelpers.get_asset_tools().create_asset(name, ASSET_DIR, asset_class, factory)
    if not asset:
        raise RuntimeError("无法创建 UE 资产：" + name)
    log("已创建 UE 资产：" + asset.get_path_name())
    return asset

def export_fbx(animation, output_path):
    os.makedirs(os.path.dirname(output_path), exist_ok=True)
    task = unreal.AssetExportTask()
    task.object = animation
    task.filename = output_path
    task.automated = True
    task.prompt = False
    task.replace_identical = True
    task.exporter = unreal.AnimSequenceExporterFBX()
    task.options = unreal.FbxExportOption()
    exported = unreal.Exporter.run_asset_export_task(task)
    if not exported or not os.path.exists(output_path):
        raise RuntimeError("FBX 导出失败：" + output_path + "；" + str(task.errors))
    log("已导出 FBX 文件：" + output_path)

def export_animation(performance, name, export_face, export_body):
    settings = unreal.MetaHumanPerformanceExportAnimationSettings()
    settings.show_export_dialog = False
    settings.package_path = ASSET_DIR
    settings.asset_name = name
    settings.enable_head_movement = (not export_face) or FACE_MOTION_MODE == "face_with_neck"
    settings.export_range = unreal.PerformanceExportRange.WHOLE_SEQUENCE
    settings.export_face = export_face
    if hasattr(settings, "export_body"):
        settings.export_body = export_body

    if export_body:
        if BODY_SKELETAL_MESH_PATH:
            target = unreal.load_asset(BODY_SKELETAL_MESH_PATH)
            if not target:
                raise RuntimeError("找不到身体目标骨骼网格：" + BODY_SKELETAL_MESH_PATH)
            settings.target_skeleton_or_skeletal_mesh = target
            if hasattr(unreal, "PerformanceExportSkeleton"):
                settings.export_skeleton = unreal.PerformanceExportSkeleton.EXISTING_SKELETON
        elif hasattr(unreal, "PerformanceExportSkeleton"):
            settings.export_skeleton = unreal.PerformanceExportSkeleton.PERFORMER_SKELETON
    else:
        target = unreal.load_asset(FACE_SKELETON_PATH)
        if not target:
            raise RuntimeError("找不到 MetaHuman 面部骨骼：" + FACE_SKELETON_PATH)
        settings.target_skeleton_or_skeletal_mesh = target

    animation = unreal.MetaHumanPerformanceExportUtils.export_animation_sequence(performance, settings)
    if not animation:
        raise RuntimeError("动画序列导出失败：" + name)
    save(animation)
    log("已导出动画序列：" + animation.get_path_name())
    return animation

try:
    log("开始执行 UE 5.8 MetaHuman 转换。")
    if not unreal.EditorAssetLibrary.does_directory_exist(ASSET_DIR):
        unreal.EditorAssetLibrary.make_directory(ASSET_DIR)

    media_name = "MS_" + TOKEN
    capture_name = "CD_" + TOKEN
    performance_name = "PERF_" + TOKEN

    media = create_asset(media_name, unreal.ImgMediaSource, unreal.ImgMediaSourceFactoryNew())
    media.set_sequence_path(FRAMES_DIR)
    media.set_editor_property("frame_rate_override", unreal.FrameRate(FPS_NUMERATOR, FPS_DENOMINATOR))
    save(media)

    capture = create_asset(capture_name, unreal.FootageCaptureData, unreal.FootageCaptureDataFactory())
    capture.set_editor_property("image_sequences", [media])
    metadata = capture.get_editor_property("metadata")
    metadata.frame_rate = float(FPS_NUMERATOR) / float(FPS_DENOMINATOR)
    metadata.device_class = unreal.FootageDeviceClass.I_PHONE13
    metadata.device_model_name = "MonocularVideo"
    capture.set_editor_property("metadata", metadata)
    save(capture)

    performance = create_asset(performance_name, unreal.MetaHumanPerformance, unreal.MetaHumanPerformanceFactoryNew())
    performance.set_editor_property("input_type", unreal.DataInputType.MONO_FOOTAGE)
    performance.set_editor_property("footage_capture_data", capture)
    performance.set_editor_property("face_tracking", WANTS_FACE)
    performance.set_editor_property("body_tracking", WANTS_BODY)
    performance.set_editor_property("skip_tongue_solve", True)
    if WANTS_BODY:
        if hasattr(performance, "auto_body_height"):
            performance.set_editor_property("auto_body_height", False)
        if hasattr(performance, "body_height"):
            performance.set_editor_property("body_height", float(BODY_HEIGHT))
        if hasattr(performance, "enable_foot_locking"):
            performance.set_editor_property("enable_foot_locking", ENABLE_FOOT_LOCKING)

    performance.set_processing_range(0, FRAME_COUNT)
    save(performance)
    result["performanceAssetPath"] = performance.get_path_name()
    can_process = performance.can_process()
    log("转换前检查：" + str(can_process))
    if not can_process:
        reason = ""
        if hasattr(performance, "get_cannot_process_tooltip_text"):
            reason = str(performance.get_cannot_process_tooltip_text())
        raise RuntimeError("视频不能开始解算。" + (" 原因：" + reason if reason else ""))
    if WANTS_BODY:
        result["bodyTrackerAvailable"] = True

    performance.set_blocking_processing(True)
    log("开始解算视频帧。")
    pipeline_result = performance.start_pipeline()
    log("解算返回：" + str(pipeline_result))
    result["processedFrames"] = performance.get_number_of_processed_frames()
    save(performance)
    if not performance.can_export_animation():
        raise RuntimeError("解算结束，但 UE 不能导出动画序列。")

    if WANTS_FACE:
        face_animation = export_animation(performance, "AS_" + TOKEN + "_Face", True, False)
        export_fbx(face_animation, FACE_FBX_PATH)
        result["faceAnimationAssetPath"] = face_animation.get_path_name()
        result["faceFbxPath"] = FACE_FBX_PATH

    if WANTS_BODY:
        body_animation = export_animation(performance, "AS_" + TOKEN + "_Body", False, True)
        body_skeleton = body_animation.get_editor_property("skeleton")
        if not body_skeleton:
            raise RuntimeError("身体动画没有关联到骨骼结构资产。")
        body_mesh_path = BODY_SKELETAL_MESH_PATH or (ASSET_DIR + "/SK_" + TOKEN + "_Body.SK_" + TOKEN + "_Body")
        body_mesh = unreal.load_asset(body_mesh_path)
        if not body_mesh:
            raise RuntimeError("找不到导出的身体骨骼网格资产：" + body_mesh_path)
        save(body_skeleton)
        save(body_mesh)
        export_fbx(body_animation, BODY_FBX_PATH)
        result["bodySkeletalMeshAssetPath"] = body_mesh.get_path_name()
        result["bodySkeletonAssetPath"] = body_skeleton.get_path_name()
        result["bodyAnimationAssetPath"] = body_animation.get_path_name()
        result["bodyFbxPath"] = BODY_FBX_PATH
        log("身体骨骼网格资产：" + body_mesh.get_path_name())
        log("身体骨骼结构资产：" + body_skeleton.get_path_name())

    result["success"] = True
    log("UE 5.8 转换及资产导出完成。")
except Exception as error:
    result["error"] = str(error)
    log("转换失败：" + str(error))
    log(traceback.format_exc())
finally:
    with open(RESULT_PATH, "w", encoding="utf-8") as handle:
        json.dump(result, handle, ensure_ascii=False, indent=2)

if not result["success"]:
    raise RuntimeError(result["error"] or "UE 5.8 转换失败")
`;
}
