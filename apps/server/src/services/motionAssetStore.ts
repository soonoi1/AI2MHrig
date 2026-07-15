import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import type { MotionAsset, MotionAssetType } from '@ai2mhrig/shared';
import { config } from '../config.js';
import { listConversionJobs } from './conversionStore.js';
import { listSourceVideos } from './sourceVideoStore.js';

function assetDirectory(assetId: string) {
  return path.join(config.storage.motionAssets, assetId);
}

function metadataPath(assetId: string) {
  return path.join(assetDirectory(assetId), 'asset.json');
}

function safeFileName(fileName: string) {
  const extension = path.extname(fileName).toLowerCase();
  const baseName = path.basename(fileName, extension).replace(/[<>:"/\\|?*\x00-\x1f]/g, '_').trim();
  return `${baseName || 'motion-asset'}${extension}`;
}

function inferEnglishMotionName(sourceName: string, motionType: MotionAssetType) {
  const normalized = sourceName.trim();
  const rules: Array<[RegExp, string]> = [
    [/自然蹲起/, 'Natural Squat'],
    [/讲解时轻微手势/, 'Gentle Presentation Gesture'],
    [/正脸眨眼待机循环/, 'Front-Facing Idle Blink Loop'],
    [/中性待机眨眼循环/, 'Neutral Idle Blink Loop'],
    [/蹲起/, 'Squat and Stand'],
    [/眨眼/, 'Blink'],
    [/点头/, 'Nod'],
    [/挥手/, 'Wave'],
    [/讲解/, 'Presentation Gesture'],
    [/待机/, 'Idle']
  ];
  const matched = rules.find(([pattern]) => pattern.test(normalized));
  const baseName = matched?.[1]
    ?? (/^[\x00-\x7f]+$/.test(normalized) ? normalized.replace(/[_-]+/g, ' ').trim() : 'Converted Motion');
  const suffix: Record<MotionAssetType, string> = {
    face: 'Face Animation',
    body: 'Body Animation',
    face_and_body: 'Face and Body Animation',
    unknown: 'Animation'
  };
  return `${baseName} - ${suffix[motionType]}`;
}

function normalizeLegacyActionName(sourceName: string) {
  const normalized = sourceName.trim().replace(/^(即梦|LibTV|libtv)[ _-]*/i, '');
  const aliases: Array<[RegExp, string]> = [
    [/neutral[_ -]?idle[_ -]?blink[_ -]?loop/i, '中性待机眨眼循环'],
    [/front[_ -]?facing[_ -]?idle[_ -]?blink[_ -]?loop/i, '正脸眨眼待机循环'],
    [/natural[_ -]?squat/i, '自然蹲起'],
    [/gentle[_ -]?presentation[_ -]?gesture/i, '讲解时轻微手势']
  ];
  return aliases.find(([pattern]) => pattern.test(normalized))?.[1] || normalized;
}

async function fileInfo(filePath: string) {
  try {
    const stat = await fs.stat(filePath);
    return { available: stat.isFile(), fileSize: stat.size };
  } catch {
    return { available: false, fileSize: 0 };
  }
}

async function listConvertedAssets(): Promise<MotionAsset[]> {
  const [jobs, sourceVideos] = await Promise.all([listConversionJobs(), listSourceVideos()]);
  const assets: MotionAsset[] = [];

  for (const job of jobs.filter((item) => item.status === 'completed')) {
    const sourceVideo = sourceVideos.find((item) => item.id === job.sourceVideoId);
    const actionName = job.actionName || normalizeLegacyActionName(job.sourceVideoName);
    const actionEnglishName = job.actionEnglishName || inferEnglishMotionName(job.sourceVideoName, 'unknown').replace(/ - Animation$/, '');
    const actionDescription = job.actionDescription || '由 UE 5.8 MetaHuman 转换任务自动生成。';
    const candidates = [
      {
        key: 'face',
        label: '面部',
        filePath: job.outputs.faceFbxPath,
        ueAnimationAssetPath: job.outputs.faceAnimationAssetPath,
        skeletonAssetPath: job.faceSkeletonPath
      },
      {
        key: 'body',
        label: '身体',
        filePath: job.outputs.bodyFbxPath,
        ueAnimationAssetPath: job.outputs.bodyAnimationAssetPath,
        skeletonAssetPath: job.outputs.bodySkeletonAssetPath
      }
    ] as const;

    for (const candidate of candidates) {
      if (!candidate.filePath) {
        continue;
      }
      const info = await fileInfo(candidate.filePath);
      const id = `motion_${job.id}_${candidate.key}`;
      assets.push({
        id,
        name: `${actionName} - ${candidate.label}动作`,
        characterId: job.characterId || sourceVideo?.characterId,
        characterName: job.characterName || sourceVideo?.characterName,
        stateTag: job.stateTag || sourceVideo?.stateTag || sourceVideo?.emotion || actionName,
        englishName: `${actionEnglishName} - ${candidate.key === 'face' ? 'Face Animation' : 'Body Animation'}`,
        motionType: candidate.key,
        format: 'fbx',
        source: 'conversion',
        fileName: path.basename(candidate.filePath),
        filePath: candidate.filePath,
        fileUrl: `/api/motion-assets/${id}/file`,
        fileSize: info.fileSize,
        available: info.available,
        previewVideoPath: job.sourceVideoPath,
        previewVideoUrl: job.sourceVideoUrl,
        sourceConversionId: job.id,
        sourceVideoId: job.sourceVideoId,
        sourceVideoName: job.sourceVideoName,
        ueAnimationAssetPath: candidate.ueAnimationAssetPath,
        skeletonAssetPath: candidate.skeletonAssetPath,
        notes: actionDescription,
        createdAt: job.createdAt,
        updatedAt: job.updatedAt
      });
    }
  }

  return assets;
}

async function listManualAssets(): Promise<MotionAsset[]> {
  await fs.mkdir(config.storage.motionAssets, { recursive: true });
  const entries = await fs.readdir(config.storage.motionAssets, { withFileTypes: true });
  const assets = await Promise.all(entries.filter((entry) => entry.isDirectory()).map(async (entry) => {
    try {
      const raw = await fs.readFile(metadataPath(entry.name), 'utf8');
      const asset = JSON.parse(raw) as MotionAsset;
      const info = await fileInfo(asset.filePath);
      return {
        ...asset,
        englishName: asset.englishName || inferEnglishMotionName(asset.name, asset.motionType),
        ...info
      };
    } catch {
      return null;
    }
  }));
  return assets.filter((asset): asset is MotionAsset => Boolean(asset));
}

export async function listMotionAssets(): Promise<MotionAsset[]> {
  const [converted, manual] = await Promise.all([listConvertedAssets(), listManualAssets()]);
  return [...manual, ...converted].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export async function getMotionAsset(assetId: string): Promise<MotionAsset | null> {
  const assets = await listMotionAssets();
  return assets.find((asset) => asset.id === assetId) ?? null;
}

export async function createManualMotionAsset(input: {
  tempPath: string;
  originalName: string;
  name?: string;
  englishName?: string;
  motionType?: MotionAssetType;
  notes?: string;
  characterId?: string;
  characterName?: string;
  stateTag?: string;
  previewTempPath?: string;
  previewOriginalName?: string;
}): Promise<MotionAsset> {
  const extension = path.extname(input.originalName).toLowerCase();
  if (!['.fbx', '.uasset'].includes(extension)) {
    throw new Error('只支持 FBX 或 UASSET 骨骼资产文件。');
  }

  const now = new Date().toISOString();
  const id = `motion_manual_${now.replace(/\D/g, '').slice(0, 14)}_${crypto.randomUUID().slice(0, 8)}`;
  const directory = assetDirectory(id);
  const fileName = safeFileName(input.originalName);
  const filePath = path.join(directory, fileName);
  await fs.mkdir(directory, { recursive: true });
  await fs.rename(input.tempPath, filePath);
  let previewVideoPath: string | undefined;
  if (input.previewTempPath && input.previewOriginalName) {
    const previewExtension = path.extname(input.previewOriginalName).toLowerCase();
    if (!['.mp4', '.mov', '.webm', '.mkv', '.avi', '.m4v'].includes(previewExtension)) {
      throw new Error('动作预览只支持常见视频文件。');
    }
    const previewFileName = safeFileName(`preview${previewExtension}`);
    previewVideoPath = path.join(directory, previewFileName);
    await fs.rename(input.previewTempPath, previewVideoPath);
  }
  const info = await fileInfo(filePath);

  const asset: MotionAsset = {
    id,
    name: input.name?.trim() || path.basename(fileName, extension),
    characterId: input.characterId?.trim() || undefined,
    characterName: input.characterName?.trim() || undefined,
    stateTag: input.stateTag?.trim() || undefined,
    englishName: input.englishName?.trim() || inferEnglishMotionName(input.name || fileName, input.motionType ?? 'unknown'),
    motionType: input.motionType ?? 'unknown',
    format: extension === '.fbx' ? 'fbx' : 'uasset',
    source: 'manual_upload',
    fileName,
    filePath,
    fileUrl: `/api/motion-assets/${id}/file`,
    fileSize: info.fileSize,
    available: info.available,
    previewVideoPath,
    previewVideoUrl: previewVideoPath ? `/api/motion-assets/${id}/preview` : undefined,
    notes: input.notes?.trim() || undefined,
    createdAt: now,
    updatedAt: now
  };
  await fs.writeFile(metadataPath(id), JSON.stringify(asset, null, 2), 'utf8');
  return asset;
}
