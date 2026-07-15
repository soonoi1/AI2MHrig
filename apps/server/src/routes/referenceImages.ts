import { Router } from 'express';
import multer from 'multer';
import path from 'node:path';
import { spawn } from 'node:child_process';
import type { GenerateReferenceImagesRequest } from '@ai2mhrig/shared';
import { config } from '../config.js';
import { getProviderSettings } from '../services/providerSettingsStore.js';
import { generateReferenceImagesWithLibTv } from '../services/referenceImageGenerator.js';
import {
  createGeneratedReferenceImage,
  createLinkedReferenceImage,
  createUploadedReferenceImage,
  deleteReferenceImage,
  getReferenceImage,
  listReferenceImages,
  parseReferenceImageMetadataInput,
  saveReferenceImage
} from '../services/referenceImageStore.js';

const upload = multer({
  dest: config.storage.uploads,
  limits: {
    fileSize: 50 * 1024 * 1024
  },
  fileFilter: (_req, file, cb) => {
    const isImageMime = file.mimetype.startsWith('image/');
    const hasImageExtension = /\.(png|jpe?g|webp|gif|bmp)$/i.test(file.originalname);

    if (isImageMime || hasImageExtension) {
      cb(null, true);
      return;
    }

    cb(new Error('只支持上传图片文件。'));
  }
});

export const referenceImagesRouter = Router();

referenceImagesRouter.get('/', async (_req, res, next) => {
  try {
    res.json({ assets: await listReferenceImages() });
  } catch (error) {
    next(error);
  }
});

referenceImagesRouter.get('/:assetId/file', async (req, res, next) => {
  try {
    const asset = await getReferenceImage(req.params.assetId);
    if (!asset) {
      res.status(404).json({ error: 'Reference image not found' });
      return;
    }

    res.sendFile(path.resolve(asset.imagePath));
  } catch (error) {
    next(error);
  }
});

referenceImagesRouter.post('/upload', upload.single('image'), async (req, res, next) => {
  try {
    if (!req.file) {
      res.status(400).json({ error: '请上传 image 文件。' });
      return;
    }

    const asset = await createUploadedReferenceImage({
      tempPath: req.file.path,
      originalName: req.file.originalname,
      metadata: parseReferenceImageMetadataInput(req.body as Record<string, unknown>)
    });

    res.status(201).json({ asset });
  } catch (error) {
    next(error);
  }
});

referenceImagesRouter.post('/import', async (req, res, next) => {
  try {
    const body = req.body as Record<string, unknown>;
    const filePath = typeof body.filePath === 'string' ? body.filePath.trim() : '';
    if (!filePath) {
      res.status(400).json({ error: 'filePath 不能为空。' });
      return;
    }

    if (!/\.(png|jpe?g|webp|gif|bmp)$/i.test(filePath)) {
      res.status(400).json({ error: '只支持导入图片文件路径。' });
      return;
    }

    const asset = await createLinkedReferenceImage({
      filePath,
      copyToLibrary: body.copyToLibrary !== false,
      metadata: parseReferenceImageMetadataInput(body)
    });

    res.status(201).json({ asset });
  } catch (error) {
    next(error);
  }
});

referenceImagesRouter.post('/generate', async (req, res, next) => {
  try {
    const body = req.body as GenerateReferenceImagesRequest;
    const settings = await getProviderSettings();
    const result = await generateReferenceImagesWithLibTv({
      request: body,
      settings: settings.libtv
    });

    const metadata = parseReferenceImageMetadataInput(body as Record<string, unknown>);
    const assets = [];
    for (const image of result.images) {
      assets.push(
        await createGeneratedReferenceImage({
          imagePath: image.imagePath,
          provider: 'libtv',
          prompt: image.prompt,
          negativePrompt: image.negativePrompt,
          metadata
        })
      );
    }

    res.status(201).json({ assets, logs: result.logs });
  } catch (error) {
    next(error);
  }
});

referenceImagesRouter.patch('/:assetId', async (req, res, next) => {
  try {
    const asset = await getReferenceImage(req.params.assetId);
    if (!asset) {
      res.status(404).json({ error: 'Reference image not found' });
      return;
    }

    const metadata = parseReferenceImageMetadataInput(req.body as Record<string, unknown>);
    const updated = await saveReferenceImage({
      ...asset,
      name: metadata.name ?? asset.name,
      characterId: metadata.characterId ?? asset.characterId,
      characterName: metadata.characterName ?? asset.characterName,
      shotType: metadata.shotType ?? asset.shotType,
      ageGroup: metadata.ageGroup ?? asset.ageGroup,
      gender: metadata.gender ?? asset.gender,
      ethnicity: metadata.ethnicity ?? asset.ethnicity,
      skinTone: metadata.skinTone ?? asset.skinTone,
      hairStyle: metadata.hairStyle ?? asset.hairStyle,
      hairColor: metadata.hairColor ?? asset.hairColor,
      faceShape: metadata.faceShape ?? asset.faceShape,
      bodyType: metadata.bodyType ?? asset.bodyType,
      style: metadata.style ?? asset.style,
      camera: metadata.camera ?? asset.camera,
      lighting: metadata.lighting ?? asset.lighting,
      clothing: metadata.clothing ?? asset.clothing,
      background: metadata.background ?? asset.background,
      tags: metadata.tags ?? asset.tags,
      usageTags: metadata.usageTags ?? asset.usageTags,
      status: metadata.status ?? asset.status,
      notes: metadata.notes ?? asset.notes
    });

    res.json({ asset: updated });
  } catch (error) {
    next(error);
  }
});

referenceImagesRouter.delete('/:assetId', async (req, res, next) => {
  try {
    const asset = await deleteReferenceImage(req.params.assetId);
    if (!asset) {
      res.status(404).json({ error: 'Reference image not found' });
      return;
    }

    res.json({ asset });
  } catch (error) {
    next(error);
  }
});

referenceImagesRouter.post('/:assetId/open-folder', async (req, res, next) => {
  try {
    const asset = await getReferenceImage(req.params.assetId);
    if (!asset) {
      res.status(404).json({ error: 'Reference image not found' });
      return;
    }

    if (process.platform === 'win32') {
      spawn('explorer.exe', [`/select,${path.resolve(asset.imagePath)}`], {
        detached: true,
        stdio: 'ignore',
        windowsHide: true
      }).unref();
    } else {
      spawn('open', [path.dirname(path.resolve(asset.imagePath))], {
        detached: true,
        stdio: 'ignore'
      }).unref();
    }

    res.json({ ok: true });
  } catch (error) {
    next(error);
  }
});
