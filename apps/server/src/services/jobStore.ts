import fs from 'node:fs/promises';
import path from 'node:path';
import type { JobRecord } from '@ai2mhrig/shared';
import { config } from '../config.js';

async function ensureStorage() {
  await Promise.all([
    fs.mkdir(config.storage.uploads, { recursive: true }),
    fs.mkdir(config.storage.videos, { recursive: true }),
    fs.mkdir(config.storage.sourceVideos, { recursive: true }),
    fs.mkdir(config.storage.referenceImages, { recursive: true }),
    fs.mkdir(config.storage.jobs, { recursive: true }),
    fs.mkdir(config.storage.conversions, { recursive: true }),
    fs.mkdir(config.storage.motionAssets, { recursive: true }),
    fs.mkdir(config.storage.exports, { recursive: true }),
    fs.mkdir(config.storage.appConfig, { recursive: true })
  ]);
}

function jobPath(jobId: string) {
  return path.join(config.storage.jobs, `${jobId}.json`);
}

export async function initStorage() {
  await ensureStorage();
}

export async function saveJob(job: JobRecord) {
  await ensureStorage();
  await fs.writeFile(jobPath(job.jobId), JSON.stringify(job, null, 2), 'utf8');
}

export async function getJob(jobId: string): Promise<JobRecord | null> {
  try {
    const raw = await fs.readFile(jobPath(jobId), 'utf8');
    return JSON.parse(raw) as JobRecord;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
      return null;
    }
    throw error;
  }
}

export async function listJobs(): Promise<JobRecord[]> {
  await ensureStorage();
  const files = await fs.readdir(config.storage.jobs);
  const jobs = await Promise.all(
    files
      .filter((file) => file.endsWith('.json'))
      .map(async (file) => {
        const raw = await fs.readFile(path.join(config.storage.jobs, file), 'utf8');
        return JSON.parse(raw) as JobRecord;
      })
  );

  return jobs.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}
