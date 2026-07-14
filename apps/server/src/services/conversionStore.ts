import fs from 'node:fs/promises';
import path from 'node:path';
import type { ConversionJob } from '@ai2mhrig/shared';
import { config } from '../config.js';

async function ensureStore() {
  await fs.mkdir(config.storage.conversions, { recursive: true });
}

function jobPath(jobId: string) {
  return path.join(config.storage.conversions, jobId, 'job.json');
}

export async function saveConversionJob(job: ConversionJob): Promise<ConversionJob> {
  await ensureStore();
  await fs.mkdir(path.dirname(jobPath(job.id)), { recursive: true });
  await fs.writeFile(jobPath(job.id), JSON.stringify(job, null, 2), 'utf8');
  return job;
}

export async function getConversionJob(jobId: string): Promise<ConversionJob | null> {
  try {
    const raw = await fs.readFile(jobPath(jobId), 'utf8');
    return JSON.parse(raw) as ConversionJob;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
      return null;
    }
    throw error;
  }
}

export async function listConversionJobs(): Promise<ConversionJob[]> {
  await ensureStore();
  const entries = await fs.readdir(config.storage.conversions, { withFileTypes: true });
  const jobs = await Promise.all(
    entries
      .filter((entry) => entry.isDirectory())
      .map((entry) => getConversionJob(entry.name))
  );

  return jobs
    .filter((job): job is ConversionJob => Boolean(job))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

