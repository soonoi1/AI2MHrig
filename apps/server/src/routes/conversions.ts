import path from 'node:path';
import { spawn } from 'node:child_process';
import { Router } from 'express';
import type { CreateConversionRequest } from '@ai2mhrig/shared';
import { getConversionJob, listConversionJobs } from '../services/conversionStore.js';
import {
  createConversionJob,
  getConversionCapabilities,
  retryConversionJob
} from '../services/conversionRunner.js';

export const conversionsRouter = Router();

conversionsRouter.get('/', async (_req, res, next) => {
  try {
    res.json({ jobs: await listConversionJobs() });
  } catch (error) {
    next(error);
  }
});

conversionsRouter.get('/capabilities', async (_req, res, next) => {
  try {
    res.json(await getConversionCapabilities());
  } catch (error) {
    next(error);
  }
});

conversionsRouter.get('/:jobId', async (req, res, next) => {
  try {
    const job = await getConversionJob(req.params.jobId);
    if (!job) {
      res.status(404).json({ error: '找不到转换任务。' });
      return;
    }
    res.json({ job });
  } catch (error) {
    next(error);
  }
});

conversionsRouter.post('/', async (req, res, next) => {
  try {
    const body = req.body as CreateConversionRequest;
    if (!body.sourceVideoId || !['face', 'body', 'face_and_body'].includes(body.mode)) {
      res.status(400).json({ error: '请选择源视频和正确的转换范围。' });
      return;
    }
    res.status(201).json({ job: await createConversionJob(body) });
  } catch (error) {
    next(error);
  }
});

conversionsRouter.post('/:jobId/retry', async (req, res, next) => {
  try {
    res.status(201).json({ job: await retryConversionJob(req.params.jobId) });
  } catch (error) {
    next(error);
  }
});

conversionsRouter.post('/:jobId/open-output', async (req, res, next) => {
  try {
    const job = await getConversionJob(req.params.jobId);
    if (!job) {
      res.status(404).json({ error: '找不到转换任务。' });
      return;
    }
    const outputPath = job.outputs.faceFbxPath || job.outputs.bodyFbxPath || job.outputs.ueLogPath;
    if (!outputPath) {
      res.status(400).json({ error: '这个任务还没有可打开的输出文件。' });
      return;
    }
    if (process.platform === 'win32') {
      spawn('explorer.exe', [`/select,${path.resolve(outputPath)}`], { detached: true, stdio: 'ignore', windowsHide: true }).unref();
    } else {
      spawn('open', [path.dirname(path.resolve(outputPath))], { detached: true, stdio: 'ignore' }).unref();
    }
    res.json({ ok: true });
  } catch (error) {
    next(error);
  }
});

