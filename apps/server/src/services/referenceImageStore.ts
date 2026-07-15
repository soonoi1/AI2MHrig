import fs from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import type {
  ReferenceImageAsset,
  ReferenceImageMetadataInput,
  ReferenceImageShotType,
  ReferenceImageSourceType,
  ReferenceImageStatus,
  VideoProviderId
} from '@ai2mhrig/shared';
import { config } from '../config.js';

const indexPath = path.join(config.storage.referenceImages, 'index.json');

function nowIso() {
  return new Date().toISOString();
}

function createAssetId() {
  return `ri_${new Date().toISOString().replace(/[-:TZ.]/g, '').slice(0, 14)}_${randomUUID().slice(0, 8)}`;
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

function readString(input: Record<string, unknown>, key: keyof ReferenceImageMetadataInput) {
  const value = input[key];
  return typeof value === 'string' ? value.trim() : undefined;
}

export function parseReferenceImageMetadataInput(input: Record<string, unknown>): ReferenceImageMetadataInput {
  return {
    name: readString(input, 'name'),
    characterId: readString(input, 'characterId'),
    characterName: readString(input, 'characterName'),
    shotType: (input.shotType as ReferenceImageShotType) || undefined,
    ageGroup: readString(input, 'ageGroup'),
    gender: readString(input, 'gender'),
    ethnicity: readString(input, 'ethnicity'),
    skinTone: readString(input, 'skinTone'),
    hairStyle: readString(input, 'hairStyle'),
    hairColor: readString(input, 'hairColor'),
    faceShape: readString(input, 'faceShape'),
    bodyType: readString(input, 'bodyType'),
    style: readString(input, 'style'),
    camera: readString(input, 'camera'),
    lighting: readString(input, 'lighting'),
    clothing: readString(input, 'clothing'),
    background: readString(input, 'background'),
    tags: normalizeList(input.tags),
    usageTags: normalizeList(input.usageTags),
    status: (input.status as ReferenceImageStatus) || undefined,
    notes: readString(input, 'notes')
  };
}

async function ensureStore() {
  await fs.mkdir(config.storage.referenceImages, { recursive: true });
}

async function readAssets(): Promise<ReferenceImageAsset[]> {
  await ensureStore();
  try {
    const raw = await fs.readFile(indexPath, 'utf8');
    return JSON.parse(raw) as ReferenceImageAsset[];
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
      return [];
    }
    throw error;
  }
}

async function writeAssets(assets: ReferenceImageAsset[]) {
  await ensureStore();
  await fs.writeFile(indexPath, JSON.stringify(assets, null, 2), 'utf8');
}

function createFileUrl(assetId: string) {
  return `/api/reference-images/${assetId}/file`;
}

function buildAsset(params: {
  id?: string;
  sourceType: ReferenceImageSourceType;
  provider?: ReferenceImageAsset['provider'];
  imagePath: string;
  originalPath?: string;
  prompt?: string;
  negativePrompt?: string;
  metadata: ReferenceImageMetadataInput;
  status?: ReferenceImageStatus;
}): ReferenceImageAsset {
  const id = params.id ?? createAssetId();
  const now = nowIso();
  const fallbackName = path.basename(params.imagePath, path.extname(params.imagePath));

  return {
    id,
    name: params.metadata.name || fallbackName,
    characterId: params.metadata.characterId || id,
    characterName: params.metadata.characterName || params.metadata.name || fallbackName,
    sourceType: params.sourceType,
    provider: params.provider,
    imagePath: params.imagePath,
    imageUrl: createFileUrl(id),
    originalPath: params.originalPath,
    prompt: params.prompt,
    negativePrompt: params.negativePrompt,
    shotType: params.metadata.shotType || 'face',
    ageGroup: params.metadata.ageGroup || '25岁',
    gender: params.metadata.gender || '女性',
    ethnicity: params.metadata.ethnicity || '东亚',
    skinTone: params.metadata.skinTone || '自然浅肤',
    hairStyle: params.metadata.hairStyle || '中长直发',
    hairColor: params.metadata.hairColor || '黑色',
    faceShape: params.metadata.faceShape || '鹅蛋脸',
    bodyType: params.metadata.bodyType || '标准',
    style: params.metadata.style || '写实棚拍',
    camera: params.metadata.camera || '正脸固定镜头',
    lighting: params.metadata.lighting || '柔和棚灯',
    clothing: params.metadata.clothing || '纯色上衣',
    background: params.metadata.background || '纯灰背景',
    tags: params.metadata.tags ?? [],
    usageTags: params.metadata.usageTags ?? ['视频驱动参考图'],
    status: params.metadata.status || params.status || 'ready',
    notes: params.metadata.notes,
    createdAt: now,
    updatedAt: now
  };
}

export async function listReferenceImages(): Promise<ReferenceImageAsset[]> {
  const assets = await readAssets();
  return assets.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

export async function getReferenceImage(assetId: string): Promise<ReferenceImageAsset | null> {
  const assets = await readAssets();
  return assets.find((asset) => asset.id === assetId) ?? null;
}

export async function saveReferenceImage(asset: ReferenceImageAsset): Promise<ReferenceImageAsset> {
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

export async function deleteReferenceImage(assetId: string): Promise<ReferenceImageAsset | null> {
  const assets = await readAssets();
  const asset = assets.find((item) => item.id === assetId);
  if (!asset) {
    return null;
  }

  await writeAssets(assets.filter((item) => item.id !== assetId));

  const resolvedImagePath = path.resolve(asset.imagePath);
  const resolvedLibraryRoot = path.resolve(config.storage.referenceImages);
  if (resolvedImagePath.startsWith(`${resolvedLibraryRoot}${path.sep}`)) {
    await fs.rm(path.dirname(resolvedImagePath), { recursive: true, force: true });
  }

  return asset;
}

export async function createUploadedReferenceImage(params: {
  tempPath: string;
  originalName: string;
  metadata: ReferenceImageMetadataInput;
}): Promise<ReferenceImageAsset> {
  const id = createAssetId();
  const extension = path.extname(params.originalName) || '.png';
  const assetDir = path.join(config.storage.referenceImages, id);
  await fs.mkdir(assetDir, { recursive: true });

  const imagePath = path.join(assetDir, `reference${extension}`);
  await fs.rename(params.tempPath, imagePath);

  const asset = buildAsset({
    id,
    sourceType: 'upload',
    provider: 'manual',
    imagePath,
    originalPath: params.originalName,
    metadata: {
      ...params.metadata,
      status: params.metadata.status || 'ready'
    }
  });

  return saveReferenceImage(asset);
}

export async function createLinkedReferenceImage(params: {
  filePath: string;
  copyToLibrary: boolean;
  metadata: ReferenceImageMetadataInput;
}): Promise<ReferenceImageAsset> {
  const sourcePath = path.resolve(params.filePath);
  await fs.access(sourcePath);

  const id = createAssetId();
  let imagePath = sourcePath;

  if (params.copyToLibrary) {
    const assetDir = path.join(config.storage.referenceImages, id);
    await fs.mkdir(assetDir, { recursive: true });
    imagePath = path.join(assetDir, path.basename(sourcePath));
    await fs.copyFile(sourcePath, imagePath);
  }

  const asset = buildAsset({
    id,
    sourceType: 'linked_file',
    provider: 'manual',
    imagePath,
    originalPath: sourcePath,
    metadata: {
      ...params.metadata,
      status: params.metadata.status || 'ready'
    }
  });

  return saveReferenceImage(asset);
}

export async function createGeneratedReferenceImage(params: {
  imagePath: string;
  provider: VideoProviderId;
  prompt?: string;
  negativePrompt?: string;
  metadata: ReferenceImageMetadataInput;
}): Promise<ReferenceImageAsset> {
  const asset = buildAsset({
    sourceType: 'libtv_generated',
    provider: params.provider,
    imagePath: params.imagePath,
    prompt: params.prompt,
    negativePrompt: params.negativePrompt,
    metadata: {
      ...params.metadata,
      tags: Array.from(new Set([...(params.metadata.tags ?? []), 'LibTV生成', '人物参考图'])),
      usageTags: Array.from(new Set([...(params.metadata.usageTags ?? []), '视频驱动参考图'])),
      status: params.metadata.status || 'ready'
    }
  });

  return saveReferenceImage(asset);
}
