import fs from 'node:fs/promises';
import path from 'node:path';
import type { CreateJobRequest, JobRecord } from '@ai2mhrig/shared';
import { config } from '../config.js';
import { createVideoAdapter } from '../adapters/index.js';
import { createJobRecord, withStatus } from './jobModel.js';
import { saveJob } from './jobStore.js';
import { getProviderSettings } from './providerSettingsStore.js';
import { registerGeneratedSourceVideo } from './sourceVideoStore.js';

function createJobId() {
  const stamp = new Date().toISOString().replace(/[-:TZ.]/g, '').slice(0, 14);
  const suffix = Math.random().toString(36).slice(2, 8);
  return `${stamp}-${suffix}`;
}

export async function createJobFromUpload(params: {
  request: CreateJobRequest;
  file: Express.Multer.File;
}): Promise<JobRecord> {
  const jobId = createJobId();
  const now = new Date().toISOString();
  const jobUploadDir = path.join(config.storage.uploads, jobId);
  await fs.mkdir(jobUploadDir, { recursive: true });

  const extension = path.extname(params.file.originalname) || '.png';
  const imagePath = path.join(jobUploadDir, `input${extension}`);
  await fs.rename(params.file.path, imagePath);

  const job = createJobRecord({
    jobId,
    request: params.request,
    imagePath,
    imageUrl: `/media/uploads/${jobId}/input${extension}`,
    now
  });

  await saveJob(job);
  void runVideoGeneration(job);

  return job;
}

async function runVideoGeneration(initialJob: JobRecord) {
  let job = withStatus(initialJob, 'generating_video', '开始生成视频。');
  await saveJob(job);

  try {
    const providerSettings = await getProviderSettings();
    const provider = job.input.provider ?? providerSettings.activeProvider;
    const adapter = createVideoAdapter(provider, providerSettings);
    const result = await adapter.generate(job);

    job = {
      ...withStatus(job, 'video_ready', '视频生成完成，UE 阶段已预留等待后续接入。'),
      outputs: {
        ...job.outputs,
        videoPath: result.videoPath,
        videoUrl: result.videoUrl
      },
      logs: [...job.logs, ...result.logs]
    };

    await saveJob(job);
    await registerGeneratedSourceVideo({ job, provider });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    job = {
      ...withStatus(job, 'failed', `视频生成失败：${message}`),
      error: message
    };
    await saveJob(job);
  }
}
