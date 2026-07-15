import { Router } from 'express';
import multer from 'multer';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { config } from '../config.js';
import {
  createLinkedSourceVideo,
  createUploadedSourceVideo,
  getSourceVideo,
  listSourceVideos,
  parseMetadataInput,
  saveSourceVideo
} from '../services/sourceVideoStore.js';

const upload = multer({
  dest: config.storage.uploads,
  limits: {
    fileSize: 2 * 1024 * 1024 * 1024
  },
  fileFilter: (_req, file, cb) => {
    const isVideoMime = file.mimetype.startsWith('video/');
    const hasVideoExtension = /\.(mp4|mov|webm|mkv|avi|m4v)$/i.test(file.originalname);

    if (isVideoMime || hasVideoExtension) {
      cb(null, true);
      return;
    }

    cb(new Error('只支持上传视频文件。'));
  }
});

export const sourceVideosRouter = Router();

sourceVideosRouter.get('/', async (_req, res, next) => {
  try {
    res.json({ assets: await listSourceVideos() });
  } catch (error) {
    next(error);
  }
});

sourceVideosRouter.get('/:assetId/file', async (req, res, next) => {
  try {
    const asset = await getSourceVideo(req.params.assetId);
    if (!asset) {
      res.status(404).json({ error: 'Source video not found' });
      return;
    }

    res.sendFile(path.resolve(asset.videoPath));
  } catch (error) {
    next(error);
  }
});

sourceVideosRouter.post('/upload', upload.single('video'), async (req, res, next) => {
  try {
    if (!req.file) {
      res.status(400).json({ error: '请上传 video 文件。' });
      return;
    }

    const asset = await createUploadedSourceVideo({
      tempPath: req.file.path,
      originalName: req.file.originalname,
      metadata: parseMetadataInput(req.body as Record<string, unknown>)
    });

    res.status(201).json({ asset });
  } catch (error) {
    next(error);
  }
});

sourceVideosRouter.post('/import', async (req, res, next) => {
  try {
    const body = req.body as Record<string, unknown>;
    const filePath = typeof body.filePath === 'string' ? body.filePath.trim() : '';
    if (!filePath) {
      res.status(400).json({ error: 'filePath 不能为空。' });
      return;
    }

    if (!/\.(mp4|mov|webm|mkv|avi|m4v)$/i.test(filePath)) {
      res.status(400).json({ error: '只支持导入视频文件路径。' });
      return;
    }

    const asset = await createLinkedSourceVideo({
      filePath,
      copyToLibrary: body.copyToLibrary !== false,
      metadata: parseMetadataInput(body)
    });

    res.status(201).json({ asset });
  } catch (error) {
    next(error);
  }
});

sourceVideosRouter.patch('/:assetId', async (req, res, next) => {
  try {
    const asset = await getSourceVideo(req.params.assetId);
    if (!asset) {
      res.status(404).json({ error: 'Source video not found' });
      return;
    }

    const metadata = parseMetadataInput(req.body as Record<string, unknown>);
    const updated = await saveSourceVideo({
      ...asset,
      name: metadata.name ?? asset.name,
      characterId: metadata.characterId ?? asset.characterId,
      characterName: metadata.characterName ?? asset.characterName,
      referenceImageId: metadata.referenceImageId ?? asset.referenceImageId,
      stateTag: metadata.stateTag ?? asset.stateTag,
      actionName: metadata.actionName ?? asset.actionName,
      actionCategory: metadata.actionCategory ?? asset.actionCategory,
      tags: metadata.tags ?? asset.tags,
      emotion: metadata.emotion ?? asset.emotion,
      emotionColor: metadata.emotionColor ?? asset.emotionColor,
      intensity: metadata.intensity ?? asset.intensity,
      usageTags: metadata.usageTags ?? asset.usageTags,
      loopable: metadata.loopable ?? asset.loopable,
      status: metadata.status ?? asset.status,
      notes: metadata.notes ?? asset.notes
    });

    res.json({ asset: updated });
  } catch (error) {
    next(error);
  }
});

sourceVideosRouter.post('/:assetId/open-folder', async (req, res, next) => {
  try {
    const asset = await getSourceVideo(req.params.assetId);
    if (!asset) {
      res.status(404).json({ error: 'Source video not found' });
      return;
    }

    if (process.platform === 'win32') {
      spawn('explorer.exe', [`/select,${path.resolve(asset.videoPath)}`], {
        detached: true,
        stdio: 'ignore',
        windowsHide: true
      }).unref();
    } else {
      spawn('open', [path.dirname(path.resolve(asset.videoPath))], {
        detached: true,
        stdio: 'ignore'
      }).unref();
    }

    res.json({ ok: true });
  } catch (error) {
    next(error);
  }
});
