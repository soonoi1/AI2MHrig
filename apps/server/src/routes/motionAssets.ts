import path from 'node:path';
import { spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import { Router } from 'express';
import multer from 'multer';
import { ZipArchive } from 'archiver';
import type { MotionAssetType } from '@ai2mhrig/shared';
import { config } from '../config.js';
import {
  createManualMotionAsset,
  getMotionAsset,
  listMotionAssets
} from '../services/motionAssetStore.js';

const upload = multer({
  dest: config.storage.uploads,
  limits: { fileSize: 2 * 1024 * 1024 * 1024 },
  fileFilter: (_req, file, callback) => {
    const validSkeleton = file.fieldname === 'skeletonFile' && /\.(fbx|uasset)$/i.test(file.originalname);
    const validPreview = file.fieldname === 'previewVideo' && /\.(mp4|mov|webm|mkv|avi|m4v)$/i.test(file.originalname);
    if (validSkeleton || validPreview) {
      callback(null, true);
      return;
    }
    callback(new Error('骨骼只支持 FBX 或 UASSET，预览只支持常见视频文件。'));
  }
});

export const motionAssetsRouter = Router();

motionAssetsRouter.get('/', async (_req, res, next) => {
  try {
    res.json({ assets: await listMotionAssets() });
  } catch (error) {
    next(error);
  }
});

motionAssetsRouter.post('/batch-download', async (req, res, next) => {
  try {
    const requestedIds = Array.isArray(req.body?.assetIds) ? req.body.assetIds.map(String) : [];
    if (!requestedIds.length) {
      res.status(400).json({ error: '请至少选择一个骨骼资产。' });
      return;
    }
    const requested = new Set(requestedIds);
    const assets = (await listMotionAssets()).filter((asset) => requested.has(asset.id) && asset.available);
    if (!assets.length) {
      res.status(404).json({ error: '所选资产中没有可下载的骨骼文件。' });
      return;
    }

    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Disposition', 'attachment; filename="AI2MHrig-motion-assets.zip"');
    const archive = new ZipArchive({ zlib: { level: 6 } });
    archive.on('error', next);
    archive.pipe(res);
    assets.forEach((asset) => {
      const folder = [asset.characterName || '未归类角色', asset.stateTag || '未分类状态']
        .map((value) => value.replace(/[<>:"/\\|?*\x00-\x1f]/g, '_'))
        .join('/');
      archive.file(asset.filePath, { name: `${folder}/${asset.fileName}` });
    });
    archive.append(JSON.stringify(assets.map((asset) => ({
      角色: asset.characterName || '未归类角色',
      状态: asset.stateTag || '未分类状态',
      中文动作名: asset.name,
      英文动作名: asset.englishName,
      文件名: asset.fileName,
      动作简介: asset.notes || ''
    })), null, 2), { name: '资产清单.json' });
    await archive.finalize();
  } catch (error) {
    next(error);
  }
});

motionAssetsRouter.post('/upload', upload.fields([
  { name: 'skeletonFile', maxCount: 1 },
  { name: 'previewVideo', maxCount: 1 }
]), async (req, res, next) => {
  try {
    const files = (req.files ?? {}) as { skeletonFile?: Express.Multer.File[]; previewVideo?: Express.Multer.File[] };
    const skeletonFile = files.skeletonFile?.[0];
    const previewVideo = files.previewVideo?.[0];
    if (!skeletonFile) {
      res.status(400).json({ error: '请先选择骨骼文件。' });
      return;
    }
    const validTypes: MotionAssetType[] = ['face', 'body', 'face_and_body', 'unknown'];
    const requestedType = String(req.body.motionType ?? 'unknown') as MotionAssetType;
    const asset = await createManualMotionAsset({
      tempPath: skeletonFile.path,
      originalName: skeletonFile.originalname,
      name: String(req.body.name ?? ''),
      englishName: String(req.body.englishName ?? ''),
      motionType: validTypes.includes(requestedType) ? requestedType : 'unknown',
      notes: String(req.body.notes ?? ''),
      characterId: String(req.body.characterId ?? ''),
      characterName: String(req.body.characterName ?? ''),
      stateTag: String(req.body.stateTag ?? ''),
      previewTempPath: previewVideo?.path,
      previewOriginalName: previewVideo?.originalname
    });
    res.status(201).json({ asset });
  } catch (error) {
    next(error);
  }
});

motionAssetsRouter.get('/:assetId/file', async (req, res, next) => {
  try {
    const asset = await getMotionAsset(req.params.assetId);
    if (!asset?.available) {
      res.status(404).json({ error: '骨骼文件不存在。' });
      return;
    }
    res.sendFile(path.resolve(asset.filePath));
  } catch (error) {
    next(error);
  }
});

motionAssetsRouter.get('/:assetId/preview', async (req, res, next) => {
  try {
    const asset = await getMotionAsset(req.params.assetId);
    if (!asset?.previewVideoPath) {
      res.status(404).json({ error: '这个动作资产没有预览视频。' });
      return;
    }
    res.sendFile(path.resolve(asset.previewVideoPath));
  } catch (error) {
    next(error);
  }
});

motionAssetsRouter.post('/:assetId/open-folder', async (req, res, next) => {
  try {
    const asset = await getMotionAsset(req.params.assetId);
    if (!asset) {
      res.status(404).json({ error: '找不到动作资产。' });
      return;
    }
    const directory = path.dirname(path.resolve(asset.filePath));
    await fs.access(directory);
    if (process.platform === 'win32') {
      spawn('explorer.exe', [directory], {
        detached: true,
        stdio: 'ignore',
        windowsHide: false
      }).unref();
    } else {
      spawn('open', [directory], {
        detached: true,
        stdio: 'ignore'
      }).unref();
    }
    res.json({ ok: true, directory });
  } catch (error) {
    next(error);
  }
});
