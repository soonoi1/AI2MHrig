import { spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import type { JobRecord } from '@ai2mhrig/shared';
import { config } from '../config.js';
import type { VideoGenerationAdapter, VideoGenerationResult } from './types.js';

function quoteForBash(value: string) {
  return `'${value.replace(/'/g, `'\\''`)}'`;
}

export class JimengVideoAdapter implements VideoGenerationAdapter {
  async generate(job: JobRecord): Promise<VideoGenerationResult> {
    const jobVideoDir = path.join(config.storage.videos, job.jobId);
    await fs.mkdir(jobVideoDir, { recursive: true });

    const args = [
      'generate',
      '--image',
      job.input.imagePath,
      '--prompt',
      job.input.prompt,
      '--duration',
      String(job.input.duration),
      '--resolution',
      job.input.resolution,
      '--output',
      jobVideoDir
    ];

    if (job.input.negativePrompt) {
      args.push('--negative-prompt', job.input.negativePrompt);
    }

    if (job.input.seed) {
      args.push('--seed', job.input.seed);
    }

    const command = `${quoteForBash(config.jimeng.cliPath)} ${args.map(quoteForBash).join(' ')}`;
    const logs = [`执行即梦 CLI: ${config.jimeng.cliPath} ${args.join(' ')}`];

    await new Promise<void>((resolve, reject) => {
      const child = spawn(config.jimeng.shell, ['-lc', command], {
        cwd: config.repoRoot,
        windowsHide: true
      });

      const timer = setTimeout(() => {
        child.kill('SIGTERM');
        reject(new Error(`即梦 CLI 超时：${config.jimeng.timeoutMs}ms`));
      }, config.jimeng.timeoutMs);

      child.stdout.on('data', (data: Buffer) => {
        logs.push(data.toString('utf8').trim());
      });

      child.stderr.on('data', (data: Buffer) => {
        logs.push(data.toString('utf8').trim());
      });

      child.on('error', (error) => {
        clearTimeout(timer);
        reject(error);
      });

      child.on('close', (code) => {
        clearTimeout(timer);
        if (code === 0) {
          resolve();
          return;
        }
        reject(new Error(`即梦 CLI 退出码 ${code ?? 'unknown'}`));
      });
    });

    const files = await fs.readdir(jobVideoDir);
    const videoFile = files.find((file) => /\.(mp4|mov|webm)$/i.test(file));

    if (!videoFile) {
      throw new Error(`即梦 CLI 已结束，但没有在 ${jobVideoDir} 找到 mp4/mov/webm 视频文件。请根据真实 CLI 输出调整 jimengAdapter。`);
    }

    return {
      videoPath: path.join(jobVideoDir, videoFile),
      videoUrl: `/media/videos/${job.jobId}/${videoFile}`,
      logs
    };
  }
}
