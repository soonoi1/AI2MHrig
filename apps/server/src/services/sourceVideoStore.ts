import fs from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import type {
  JobRecord,
  MotionIntensity,
  SourceVideoAsset,
  SourceVideoMetadataInput,
  SourceVideoSourceType,
  SourceVideoStatus,
  VideoProviderId
} from '@ai2mhrig/shared';
import { config } from '../config.js';

const indexPath = path.join(config.storage.sourceVideos, 'index.json');

function nowIso() {
  return new Date().toISOString();
}

function createAssetId() {
  return `sv_${new Date().toISOString().replace(/[-:TZ.]/g, '').slice(0, 14)}_${randomUUID().slice(0, 8)}`;
}

function normalizeList(value: unknown): string[] {
  if (Array.isArray(value)) {
    return value.map(String).map((item) => item.trim()).filter(Boolean);
  }

  if (typeof value === 'string') {
    return value
      .split(',')
      .map((item) => item.trim())
      .filter(Boolean);
  }

  return [];
}

function parseBoolean(value: unknown, fallback = false) {
  if (typeof value === 'boolean') {
    return value;
  }
  if (typeof value === 'string') {
    return ['1', 'true', 'yes', 'on'].includes(value.toLowerCase());
  }
  return fallback;
}

export function parseMetadataInput(input: Record<string, unknown>): SourceVideoMetadataInput {
  return {
    name: typeof input.name === 'string' ? input.name.trim() : undefined,
    characterId: typeof input.characterId === 'string' ? input.characterId.trim() : undefined,
    characterName: typeof input.characterName === 'string' ? input.characterName.trim() : undefined,
    referenceImageId: typeof input.referenceImageId === 'string' ? input.referenceImageId.trim() : undefined,
    stateTag: typeof input.stateTag === 'string' ? input.stateTag.trim() : undefined,
    actionName: typeof input.actionName === 'string' ? input.actionName.trim() : undefined,
    actionCategory: typeof input.actionCategory === 'string' ? input.actionCategory.trim() : undefined,
    tags: normalizeList(input.tags),
    emotion: typeof input.emotion === 'string' ? input.emotion.trim() : undefined,
    emotionColor: typeof input.emotionColor === 'string' ? input.emotionColor.trim() : undefined,
    intensity: (input.intensity as MotionIntensity) || undefined,
    usageTags: normalizeList(input.usageTags),
    loopable: parseBoolean(input.loopable),
    notes: typeof input.notes === 'string' ? input.notes.trim() : undefined,
    status: (input.status as SourceVideoStatus) || undefined
  };
}

async function ensureStore() {
  await fs.mkdir(config.storage.sourceVideos, { recursive: true });
}

async function readAssets(): Promise<SourceVideoAsset[]> {
  await ensureStore();
  try {
    const raw = await fs.readFile(indexPath, 'utf8');
    return JSON.parse(raw) as SourceVideoAsset[];
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
      return [];
    }
    throw error;
  }
}

async function writeAssets(assets: SourceVideoAsset[]) {
  await ensureStore();
  await fs.writeFile(indexPath, JSON.stringify(assets, null, 2), 'utf8');
}

function createFileUrl(assetId: string) {
  return `/api/source-videos/${assetId}/file`;
}

function buildAsset(params: {
  id?: string;
  sourceType: SourceVideoSourceType;
  provider?: SourceVideoAsset['provider'];
  videoPath: string;
  originalPath?: string;
  referenceImagePath?: string;
  referenceImageUrl?: string;
  generationJobId?: string;
  prompt?: string;
  negativePrompt?: string;
  metadata: SourceVideoMetadataInput;
  status?: SourceVideoStatus;
}): SourceVideoAsset {
  const id = params.id ?? createAssetId();
  const now = nowIso();
  const actionName = params.metadata.actionName || params.metadata.name || path.basename(params.videoPath, path.extname(params.videoPath));

  return {
    id,
    name: params.metadata.name || actionName,
    characterId: params.metadata.characterId,
    characterName: params.metadata.characterName,
    referenceImageId: params.metadata.referenceImageId,
    stateTag: params.metadata.stateTag,
    sourceType: params.sourceType,
    provider: params.provider,
    videoPath: params.videoPath,
    videoUrl: createFileUrl(id),
    originalPath: params.originalPath,
    referenceImagePath: params.referenceImagePath,
    referenceImageUrl: params.referenceImageUrl,
    generationJobId: params.generationJobId,
    prompt: params.prompt,
    negativePrompt: params.negativePrompt,
    actionName,
    actionCategory: params.metadata.actionCategory || '未分类',
    tags: params.metadata.tags ?? [],
    emotion: params.metadata.emotion,
    emotionColor: params.metadata.emotionColor,
    intensity: params.metadata.intensity || 'medium',
    usageTags: params.metadata.usageTags ?? [],
    loopable: params.metadata.loopable ?? false,
    status: params.metadata.status || params.status || 'ready',
    notes: params.metadata.notes,
    createdAt: now,
    updatedAt: now
  };
}

export async function listSourceVideos(): Promise<SourceVideoAsset[]> {
  const assets = await readAssets();
  return assets.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

export async function getSourceVideo(assetId: string): Promise<SourceVideoAsset | null> {
  const assets = await readAssets();
  return assets.find((asset) => asset.id === assetId) ?? null;
}

export async function saveSourceVideo(asset: SourceVideoAsset): Promise<SourceVideoAsset> {
  const assets = await readAssets();
  const index = assets.findIndex((item) => item.id === asset.id);
  const updated = { ...asset, updatedAt: nowIso() };

  if (index >= 0) {
    assets[index] = updated;
  } else {
    assets.push(updated);
  }

  await writeAssets(assets);
  return updated;
}

export async function createUploadedSourceVideo(params: {
  tempPath: string;
  originalName: string;
  metadata: SourceVideoMetadataInput;
}): Promise<SourceVideoAsset> {
  const id = createAssetId();
  const extension = path.extname(params.originalName) || '.mp4';
  const assetDir = path.join(config.storage.sourceVideos, id);
  await fs.mkdir(assetDir, { recursive: true });

  const videoPath = path.join(assetDir, `source${extension}`);
  await fs.rename(params.tempPath, videoPath);

  const asset = buildAsset({
    id,
    sourceType: 'upload',
    provider: 'manual',
    videoPath,
    originalPath: params.originalName,
    metadata: {
      ...params.metadata,
      status: params.metadata.status || 'uploaded'
    }
  });

  return saveSourceVideo(asset);
}

export async function createLinkedSourceVideo(params: {
  filePath: string;
  copyToLibrary: boolean;
  metadata: SourceVideoMetadataInput;
}): Promise<SourceVideoAsset> {
  const sourcePath = path.resolve(params.filePath);
  await fs.access(sourcePath);

  const id = createAssetId();
  let videoPath = sourcePath;

  if (params.copyToLibrary) {
    const assetDir = path.join(config.storage.sourceVideos, id);
    await fs.mkdir(assetDir, { recursive: true });
    videoPath = path.join(assetDir, path.basename(sourcePath));
    await fs.copyFile(sourcePath, videoPath);
  }

  const asset = buildAsset({
    id,
    sourceType: 'linked_file',
    provider: 'manual',
    videoPath,
    originalPath: sourcePath,
    metadata: {
      ...params.metadata,
      status: params.metadata.status || 'ready'
    }
  });

  return saveSourceVideo(asset);
}

export async function registerGeneratedSourceVideo(params: {
  job: JobRecord;
  provider: VideoProviderId;
}): Promise<SourceVideoAsset | null> {
  if (!params.job.outputs.videoPath) {
    return null;
  }

  const assets = await readAssets();
  const existing = assets.find((asset) => asset.generationJobId === params.job.jobId);
  const categoryMap: Record<JobRecord['input']['outputMode'], string> = {
    face: 'face',
    body: 'body',
    face_and_body: 'face_body'
  };
  const categoryTagMap: Record<JobRecord['input']['outputMode'], string> = {
    face: '面部驱动',
    body: '身体动作',
    face_and_body: '面部 + 身体'
  };
  const providerTagMap: Record<VideoProviderId, string> = {
    jimeng: '即梦',
    libtv: 'LibTV',
    mock: '测试模式'
  };
  const metadata: SourceVideoMetadataInput = {
    name: params.job.input.action || `生成素材 ${params.job.jobId}`,
    characterId: params.job.input.characterId,
    characterName: params.job.input.characterName || params.job.input.character,
    referenceImageId: params.job.input.referenceImageId,
    stateTag: params.job.input.stateTag || params.job.input.expression || params.job.input.action,
    actionName: params.job.input.action || `生成素材 ${params.job.jobId}`,
    actionCategory: categoryMap[params.job.input.outputMode],
    tags: [categoryTagMap[params.job.input.outputMode], providerTagMap[params.provider], '生成入库'],
    emotion: params.job.input.expression,
    emotionColor: '#7dd3fc',
    intensity: 'medium',
    usageTags: ['数字人', '状态融合', '生成入库'],
    loopable: true,
    status: 'generated'
  };

  const asset = buildAsset({
    id: existing?.id,
    sourceType: 'ai_generated',
    provider: params.provider,
    videoPath: params.job.outputs.videoPath,
    referenceImagePath: params.job.input.imagePath,
    referenceImageUrl: params.job.input.imageUrl,
    generationJobId: params.job.jobId,
    prompt: params.job.input.prompt,
    negativePrompt: params.job.input.negativePrompt,
    metadata,
    status: 'generated'
  });

  return saveSourceVideo({
    ...asset,
    createdAt: existing?.createdAt ?? asset.createdAt
  });
}
