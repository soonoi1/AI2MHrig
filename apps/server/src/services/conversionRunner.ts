import { createWriteStream } from 'node:fs';
import fs from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { spawn } from 'node:child_process';
import type {
  ConversionCapabilitiesResponse,
  ConversionJob,
  ConversionStep,
  ConversionStepKey,
  CreateConversionRequest
} from '@ai2mhrig/shared';
import { config } from '../config.js';
import { buildUnrealConversionScript } from '../ue/conversionScriptBuilder.js';
import { getSourceVideo, saveSourceVideo } from './sourceVideoStore.js';
import { getConversionJob, listConversionJobs, saveConversionJob } from './conversionStore.js';

interface VideoProbeResult {
  streams?: Array<{
    codec_type?: string;
    avg_frame_rate?: string;
    r_frame_rate?: string;
  }>;
}

interface UnrealResult {
  success: boolean;
  performanceAssetPath?: string;
  faceAnimationAssetPath?: string;
  bodySkeletalMeshAssetPath?: string;
  bodySkeletonAssetPath?: string;
  bodyAnimationAssetPath?: string;
  faceFbxPath?: string;
  bodyFbxPath?: string;
  bodyTrackerAvailable?: boolean;
  processedFrames?: number;
  error?: string;
}

let conversionQueue = Promise.resolve();

function createConversionId() {
  const stamp = new Date().toISOString().replace(/[-:TZ.]/g, '').slice(0, 14);
  return `conv_${stamp}_${randomUUID().slice(0, 8)}`;
}

function createSteps(): ConversionStep[] {
  return [
    { key: 'preflight', title: '环境检查', status: 'pending', description: '检查视频、UE 5.8、工程和 MetaHuman 插件。' },
    { key: 'extract_frames', title: '视频抽帧', status: 'pending', description: '把视频拆成 UE 可以逐帧读取的图片序列。' },
    { key: 'ue_solve', title: 'MetaHuman 解算', status: 'pending', description: '由 UE 5.8 分析面部或身体运动。' },
    { key: 'export_assets', title: '导出骨骼动画', status: 'pending', description: '生成动画序列和可交换的 FBX 文件。' }
  ];
}

function normalizeTargetFolder(value: string) {
  const trimmed = value.trim().replace(/\/+$/, '');
  if (!trimmed.startsWith('/Game/')) {
    throw new Error('UE 目标目录必须以 /Game/ 开头。');
  }
  return trimmed;
}

function defaultEnglishActionName(sourceName: string) {
  const rules: Array<[RegExp, string]> = [
    [/蹲起/, 'Squat and Stand'],
    [/眨眼/, 'Blink'],
    [/点头/, 'Nod'],
    [/挥手/, 'Wave'],
    [/讲解|手势/, 'Presentation Gesture'],
    [/待机/, 'Idle']
  ];
  return rules.find(([pattern]) => pattern.test(sourceName))?.[1] ?? 'Converted Motion';
}

function safeExportName(value: string) {
  return value.replace(/[<>:"/\\|?*\x00-\x1f]/g, '_').trim() || '动作';
}

export async function createConversionJob(request: CreateConversionRequest): Promise<ConversionJob> {
  const source = await getSourceVideo(request.sourceVideoId);
  if (!source) {
    throw new Error('找不到要转换的源视频素材。');
  }

  const id = createConversionId();
  const now = new Date().toISOString();
  const targetBase = normalizeTargetFolder(request.targetFolder || config.unreal.targetFolder);
  const job: ConversionJob = {
    id,
    sourceVideoId: source.id,
    sourceVideoName: source.name,
    sourceVideoPath: source.videoPath,
    sourceVideoUrl: source.videoUrl,
    characterId: source.characterId,
    characterName: source.characterName,
    stateTag: source.stateTag || source.emotion || source.actionName,
    mode: request.mode,
    faceMotionMode: request.faceMotionMode ?? 'face_with_neck',
    actionName: request.actionName?.trim() || source.actionName || source.name,
    actionEnglishName: request.actionEnglishName?.trim() || defaultEnglishActionName(source.actionName || source.name),
    actionDescription: request.actionDescription?.trim() || source.notes?.trim() || '用于 MetaHuman 骨骼驱动的动作资产。',
    status: 'queued',
    progress: 0,
    ueEditorPath: path.resolve(request.ueEditorPath || config.unreal.editorPath),
    ueProjectPath: path.resolve(request.ueProjectPath || config.unreal.projectPath),
    targetFolder: `${targetBase}/${id}`,
    faceSkeletonPath: request.faceSkeletonPath?.trim() || config.unreal.faceSkeletonPath,
    bodySkeletalMeshPath: request.bodySkeletalMeshPath?.trim() || undefined,
    bodyHeight: Math.min(220, Math.max(120, Number(request.bodyHeight) || 170)),
    enableFootLocking: request.enableFootLocking !== false,
    steps: createSteps(),
    outputs: {},
    logs: ['转换任务已创建，正在等待执行。'],
    error: null,
    createdAt: now,
    updatedAt: now
  };

  await saveConversionJob(job);
  enqueueConversion(job.id);
  return job;
}

export async function retryConversionJob(jobId: string): Promise<ConversionJob> {
  const existing = await getConversionJob(jobId);
  if (!existing) {
    throw new Error('找不到要重试的转换任务。');
  }

  const targetBase = existing.targetFolder.replace(new RegExp(`/${existing.id}$`), '');
  return createConversionJob({
    sourceVideoId: existing.sourceVideoId,
    mode: existing.mode,
    faceMotionMode: existing.faceMotionMode ?? 'face_with_neck',
    actionName: existing.actionName,
    actionEnglishName: existing.actionEnglishName,
    actionDescription: existing.actionDescription,
    ueEditorPath: existing.ueEditorPath,
    ueProjectPath: existing.ueProjectPath,
    targetFolder: targetBase,
    faceSkeletonPath: existing.faceSkeletonPath,
    bodySkeletalMeshPath: existing.bodySkeletalMeshPath,
    bodyHeight: existing.bodyHeight,
    enableFootLocking: existing.enableFootLocking
  });
}

export async function resumeConversionQueue() {
  const jobs = await listConversionJobs();
  for (const job of jobs.reverse()) {
    if (['queued', 'preparing', 'running_ue'].includes(job.status)) {
      await saveConversionJob({
        ...job,
        status: 'queued',
        progress: 0,
        steps: createSteps(),
        logs: [...job.logs, '服务重新启动，任务已重新加入队列。'],
        updatedAt: new Date().toISOString()
      });
      enqueueConversion(job.id);
    }
  }
}

export async function getConversionCapabilities(): Promise<ConversionCapabilitiesResponse> {
  const bodyPluginPath = getBodyTrackerPluginPath(config.unreal.editorPath);
  const [editorExists, projectExists, ffmpegAvailable, bodyPluginInstalled, recentJobs] = await Promise.all([
    exists(config.unreal.editorPath),
    exists(config.unreal.projectPath),
    commandAvailable('ffmpeg'),
    exists(bodyPluginPath),
    listConversionJobs()
  ]);
  const latestBodyJob = recentJobs.find((job) => job.mode !== 'face');
  const faceVerified = recentJobs.some((job) => job.status === 'completed' && job.mode !== 'body');
  const bodyVerified = latestBodyJob?.status === 'completed';

  return {
    capabilities: [
      {
        key: 'ue58',
        label: 'UE 5.8 程序',
        available: editorExists,
        detail: editorExists ? '已找到 UE 5.8 命令行程序。' : '没有找到 UE 5.8 命令行程序，请检查路径。'
      },
      {
        key: 'project',
        label: 'MetaHuman 工程',
        available: projectExists,
        detail: projectExists ? '已找到用于转换的 UE 5.8 工程。' : '没有找到用于转换的工程文件。'
      },
      {
        key: 'ffmpeg',
        label: '视频拆帧工具',
        available: ffmpegAvailable,
        detail: ffmpegAvailable ? '视频可以自动拆成图片序列。' : '缺少 ffmpeg，暂时不能拆分视频帧。'
      },
      {
        key: 'face',
        label: '面部动作转换',
        available: editorExists && projectExists,
        detail: editorExists && projectExists
          ? faceVerified
            ? '已通过真实视频验证，可生成面部骨骼动画。'
            : '环境已就绪，等待首次真实视频验证。'
          : '需要先修复 UE 5.8 环境。'
      },
      {
        key: 'body',
        label: '身体动作转换',
        available: bodyVerified,
        detail: bodyVerified
          ? '身体跟踪解算器已经通过真实任务验证。'
          : bodyPluginInstalled
            ? '官方身体动作捕捉插件已安装，等待真实任务验证。'
            : '尚未安装官方身体动作捕捉插件，身体任务会失败。'
      }
    ],
    defaults: {
      ueEditorPath: config.unreal.editorPath,
      ueProjectPath: config.unreal.projectPath,
      targetFolder: config.unreal.targetFolder,
      faceSkeletonPath: config.unreal.faceSkeletonPath,
      bodySkeletalMeshPath: config.unreal.bodySkeletalMeshPath
    }
  };
}

function enqueueConversion(jobId: string) {
  conversionQueue = conversionQueue
    .then(() => runConversion(jobId))
    .catch((error) => {
      console.error(`Conversion ${jobId} failed outside runner`, error);
    });
}

async function runConversion(jobId: string) {
  let job = await requireJob(jobId);
  const workDirectory = path.join(config.storage.conversions, job.id);
  const framesDirectory = path.join(workDirectory, 'frames');
  const scriptPath = path.join(workDirectory, 'run_conversion.py');
  const scriptLogPath = path.join(workDirectory, 'ue-script.log');
  const processLogPath = path.join(workDirectory, 'ue-process.log');
  const resultPath = path.join(workDirectory, 'result.json');
    const exportDirectory = path.join(config.storage.exports, 'conversions', job.id);
  const exportName = safeExportName(`${job.actionName}_${job.actionEnglishName}`);
  const faceFbxPath = path.join(exportDirectory, `${exportName}_面部.fbx`);
  const bodyFbxPath = path.join(exportDirectory, `${exportName}_身体.fbx`);

  try {
    job = await setStep(job, 'preflight', 'running', '正在检查本地文件和 UE 5.8 环境。', 'preparing', 5);
    await Promise.all([
      fs.access(job.sourceVideoPath),
      fs.access(job.ueEditorPath),
      fs.access(job.ueProjectPath)
    ]);
    if (job.mode !== 'face') {
      await fs.access(getBodyTrackerPluginPath(job.ueEditorPath)).catch(() => {
        throw new Error('尚未安装 UE 5.8 官方身体动作捕捉插件。');
      });
    }
    const project = JSON.parse(await fs.readFile(job.ueProjectPath, 'utf8')) as { EngineAssociation?: string };
    if (project.EngineAssociation !== '5.8') {
      throw new Error(`所选工程绑定的是 UE ${project.EngineAssociation || '未知版本'}，请使用独立的 UE 5.8 转换工程。`);
    }
    await fs.mkdir(framesDirectory, { recursive: true });
    await fs.mkdir(exportDirectory, { recursive: true });
    const videoInfo = await probeVideo(job.sourceVideoPath);
    job = await setStep(job, 'preflight', 'completed', '视频、UE 5.8 和转换工程检查通过。', 'preparing', 15);

    job = await setStep(job, 'extract_frames', 'running', '正在把视频拆成逐帧图片。', 'preparing', 20);
    const framePattern = path.join(framesDirectory, '%06d.jpg');
    await runProcess('ffmpeg', ['-y', '-loglevel', 'error', '-i', job.sourceVideoPath, '-an', '-q:v', '2', framePattern]);
    const frameCount = (await fs.readdir(framesDirectory)).filter((file) => file.endsWith('.jpg')).length;
    if (!frameCount) {
      throw new Error('视频抽帧完成后没有得到任何图片。');
    }
    job = await setStep(job, 'extract_frames', 'completed', `视频已拆分为 ${frameCount} 帧图片。`, 'preparing', 35);

    const token = `${job.actionEnglishName}_${job.id}`.replace(/[^A-Za-z0-9_]/g, '_');
    const script = buildUnrealConversionScript({
      mode: job.mode,
      faceMotionMode: job.faceMotionMode ?? 'face_with_neck',
      framesDirectory,
      resultPath,
      scriptLogPath,
      targetFolder: job.targetFolder,
      assetToken: token,
      faceSkeletonPath: job.faceSkeletonPath,
      bodySkeletalMeshPath: job.bodySkeletalMeshPath,
      faceFbxPath,
      bodyFbxPath,
      frameRateNumerator: videoInfo.numerator,
      frameRateDenominator: videoInfo.denominator,
      frameCount,
      bodyHeight: job.bodyHeight,
      enableFootLocking: job.enableFootLocking
    });
    await fs.writeFile(scriptPath, script, 'utf8');

    job = await setStep(job, 'ue_solve', 'running', 'UE 5.8 已启动，正在分析视频中的动作。', 'running_ue', 45, {
      frameDirectory: framesDirectory,
      ueLogPath: processLogPath,
      resultPath
    });
    await runProcess(
      job.ueEditorPath,
      [job.ueProjectPath, '-nop4', '-nosplash', '-unattended', '-stdout', '-FullStdOutLogOutput', `-ExecutePythonScript=${scriptPath}`],
      processLogPath,
      config.unreal.timeoutMs
    );

    const unrealResult = JSON.parse(await fs.readFile(resultPath, 'utf8')) as UnrealResult;
    const scriptLogs = await readLogLines(scriptLogPath);
    if (!unrealResult.success) {
      throw new Error(unrealResult.error || 'UE 5.8 没有返回成功结果。');
    }
    if (!unrealResult.performanceAssetPath) {
      throw new Error('UE 5.8 未生成 MetaHuman Performance 资产。');
    }
    if (job.mode !== 'body' && (!unrealResult.faceAnimationAssetPath || !unrealResult.faceFbxPath || !(await exists(unrealResult.faceFbxPath)))) {
      throw new Error('面部动画序列或 FBX 文件没有真实生成。');
    }
    if (job.mode !== 'face' && (!unrealResult.bodySkeletalMeshAssetPath || !unrealResult.bodySkeletonAssetPath || !unrealResult.bodyAnimationAssetPath || !unrealResult.bodyFbxPath || !(await exists(unrealResult.bodyFbxPath)))) {
      throw new Error('身体骨骼网格、骨骼结构、动画序列或 FBX 文件没有真实生成。');
    }

    job = await setStep(job, 'ue_solve', 'completed', `UE 5.8 已解算 ${unrealResult.processedFrames ?? frameCount} 帧。`, 'running_ue', 85);
    job = await setStep(job, 'export_assets', 'completed', '动画序列和 FBX 骨骼动画文件已经生成。', 'completed', 100, {
      frameDirectory: framesDirectory,
      performanceAssetPath: unrealResult.performanceAssetPath,
      faceAnimationAssetPath: unrealResult.faceAnimationAssetPath || undefined,
      bodySkeletalMeshAssetPath: unrealResult.bodySkeletalMeshAssetPath || undefined,
      bodySkeletonAssetPath: unrealResult.bodySkeletonAssetPath || undefined,
      bodyAnimationAssetPath: unrealResult.bodyAnimationAssetPath || undefined,
      faceFbxPath: unrealResult.faceFbxPath || undefined,
      bodyFbxPath: unrealResult.bodyFbxPath || undefined,
      ueLogPath: processLogPath,
      resultPath
    }, scriptLogs);

    await fs.writeFile(
      path.join(exportDirectory, '动作说明.json'),
      JSON.stringify({
        中文动作名: job.actionName,
        英文动作名: job.actionEnglishName,
        动作简介: job.actionDescription,
        角色名称: job.characterName || '未归类角色',
        角色归档编号: job.characterId || '',
        状态分类: job.stateTag || '未分类状态',
        转换范围: job.mode,
        源视频: job.sourceVideoName,
        转换任务: job.id,
        生成时间: job.createdAt
      }, null, 2),
      'utf8'
    );

    const source = await getSourceVideo(job.sourceVideoId);
    if (source) {
      await saveSourceVideo({ ...source, status: 'converted' });
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    const scriptLogs = await readLogLines(scriptLogPath);
    job = await requireJob(jobId);
    const failedSteps = job.steps.map((step) =>
      step.status === 'running'
        ? { ...step, status: 'failed' as const, description: message }
        : step
    );
    await saveConversionJob({
      ...job,
      status: 'failed',
      steps: failedSteps,
      logs: [...job.logs, ...scriptLogs.filter((line) => !job.logs.includes(line)), `转换失败：${message}`],
      error: message,
      updatedAt: new Date().toISOString()
    });
  }
}

async function setStep(
  job: ConversionJob,
  key: ConversionStepKey,
  stepStatus: ConversionStep['status'],
  description: string,
  status: ConversionJob['status'],
  progress: number,
  outputs: Partial<ConversionJob['outputs']> = {},
  extraLogs: string[] = []
) {
  const updated: ConversionJob = {
    ...job,
    status,
    progress,
    steps: job.steps.map((step) => (step.key === key ? { ...step, status: stepStatus, description } : step)),
    outputs: { ...job.outputs, ...outputs },
    logs: [...job.logs, description, ...extraLogs.filter((line) => !job.logs.includes(line))],
    error: null,
    updatedAt: new Date().toISOString()
  };
  await saveConversionJob(updated);
  return updated;
}

async function requireJob(jobId: string) {
  const job = await getConversionJob(jobId);
  if (!job) {
    throw new Error(`找不到转换任务 ${jobId}。`);
  }
  return job;
}

async function probeVideo(videoPath: string) {
  const output = await runProcess('ffprobe', [
    '-v', 'error', '-show_entries', 'stream=codec_type,avg_frame_rate,r_frame_rate', '-of', 'json', videoPath
  ]);
  const result = JSON.parse(output) as VideoProbeResult;
  const video = result.streams?.find((stream) => stream.codec_type === 'video');
  const rate = video?.avg_frame_rate && video.avg_frame_rate !== '0/0' ? video.avg_frame_rate : video?.r_frame_rate || '30/1';
  const [rawNumerator, rawDenominator] = rate.split('/').map(Number);
  return {
    numerator: Number.isFinite(rawNumerator) && rawNumerator > 0 ? rawNumerator : 30,
    denominator: Number.isFinite(rawDenominator) && rawDenominator > 0 ? rawDenominator : 1
  };
}

function runProcess(command: string, args: string[], logPath?: string, timeoutMs = 300_000): Promise<string> {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { windowsHide: true });
    const stdout: Buffer[] = [];
    const stderr: Buffer[] = [];
    const logStream = logPath ? createWriteStream(logPath, { flags: 'w' }) : null;
    const timer = setTimeout(() => {
      child.kill();
      reject(new Error(`命令执行超过 ${Math.round(timeoutMs / 60_000)} 分钟，已停止。`));
    }, timeoutMs);

    child.stdout.on('data', (chunk: Buffer) => {
      if (stdout.reduce((size, item) => size + item.length, 0) < 5_000_000) {
        stdout.push(chunk);
      }
      logStream?.write(chunk);
    });
    child.stderr.on('data', (chunk: Buffer) => {
      if (stderr.reduce((size, item) => size + item.length, 0) < 2_000_000) {
        stderr.push(chunk);
      }
      logStream?.write(chunk);
    });
    child.on('error', (error) => {
      clearTimeout(timer);
      logStream?.end();
      reject(error);
    });
    child.on('close', (code) => {
      clearTimeout(timer);
      logStream?.end();
      const stdoutText = Buffer.concat(stdout).toString('utf8');
      const stderrText = Buffer.concat(stderr).toString('utf8');
      if (code === 0) {
        resolve(stdoutText);
      } else {
        reject(new Error(`命令执行失败（退出码 ${code ?? '未知'}）：${stderrText.slice(-2000) || stdoutText.slice(-2000)}`));
      }
    });
  });
}

async function commandAvailable(command: string) {
  try {
    await runProcess(command, ['-version'], undefined, 10_000);
    return true;
  } catch {
    return false;
  }
}

async function exists(filePath: string) {
  try {
    await fs.access(filePath);
    return true;
  } catch {
    return false;
  }
}

async function readLogLines(filePath: string) {
  try {
    const text = await fs.readFile(filePath, 'utf8');
    return text.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  } catch {
    return [];
  }
}

function getBodyTrackerPluginPath(ueEditorPath: string) {
  const engineDirectory = path.resolve(path.dirname(ueEditorPath), '..', '..');
  return path.join(
    engineDirectory,
    'Plugins',
    'Marketplace',
    'MetaHumanBodyTracker_5.8',
    'MetaHumanBodyTracker.uplugin'
  );
}
