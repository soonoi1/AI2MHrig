import { Router } from 'express';
import multer from 'multer';
import type { CreateJobRequest } from '@ai2mhrig/shared';
import { config } from '../config.js';
import { createJobFromUpload } from '../services/jobRunner.js';
import { getJob, listJobs } from '../services/jobStore.js';

const upload = multer({
  dest: config.storage.uploads,
  limits: {
    fileSize: 25 * 1024 * 1024
  },
  fileFilter: (_req, file, cb) => {
    const isImageMime = file.mimetype.startsWith('image/');
    const hasImageExtension = /\.(png|jpe?g|webp|gif|bmp|svg)$/i.test(file.originalname);

    if (isImageMime || hasImageExtension) {
      cb(null, true);
      return;
    }
    cb(new Error('只支持上传图片文件。'));
  }
});

export const jobsRouter = Router();

jobsRouter.get('/', async (_req, res, next) => {
  try {
    res.json({ jobs: await listJobs() });
  } catch (error) {
    next(error);
  }
});

jobsRouter.get('/:jobId', async (req, res, next) => {
  try {
    const job = await getJob(req.params.jobId);
    if (!job) {
      res.status(404).json({ error: 'Job not found' });
      return;
    }
    res.json({ job });
  } catch (error) {
    next(error);
  }
});

jobsRouter.post('/', upload.single('image'), async (req, res, next) => {
  try {
    if (!req.file) {
      res.status(400).json({ error: '请上传 image 文件。' });
      return;
    }

    const body = req.body as Record<string, string>;
    const request: CreateJobRequest = {
      provider: (body.provider as CreateJobRequest['provider']) || undefined,
      modelName: body.modelName?.trim() || undefined,
      aspectRatio: body.aspectRatio?.trim() || undefined,
      estimatedCost: body.estimatedCost?.trim() || undefined,
      prompt: body.prompt?.trim() ?? '',
      negativePrompt: body.negativePrompt?.trim() || undefined,
      character: body.character?.trim() || undefined,
      characterId: body.characterId?.trim() || undefined,
      characterName: body.characterName?.trim() || undefined,
      referenceImageId: body.referenceImageId?.trim() || undefined,
      stateTag: body.stateTag?.trim() || undefined,
      action: body.action?.trim() || undefined,
      expression: body.expression?.trim() || undefined,
      camera: body.camera?.trim() || undefined,
      style: body.style?.trim() || undefined,
      duration: Number(body.duration ?? 5),
      resolution: body.resolution || '1080p',
      seed: body.seed?.trim() || undefined,
      outputMode: (body.outputMode as CreateJobRequest['outputMode']) || 'face_and_body'
    };

    if (!request.prompt) {
      res.status(400).json({ error: 'prompt 不能为空。' });
      return;
    }

    if (!['face', 'body', 'face_and_body'].includes(request.outputMode)) {
      res.status(400).json({ error: 'outputMode 无效。' });
      return;
    }

    if (request.provider && !['mock', 'jimeng', 'libtv'].includes(request.provider)) {
      res.status(400).json({ error: 'provider 无效。' });
      return;
    }

    if (!Number.isFinite(request.duration) || request.duration <= 0) {
      res.status(400).json({ error: 'duration 必须是正数。' });
      return;
    }

    const job = await createJobFromUpload({ request, file: req.file });
    res.status(201).json({ job });
  } catch (error) {
    next(error);
  }
});
