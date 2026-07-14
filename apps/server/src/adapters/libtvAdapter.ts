import { spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import type { JobRecord, LibTvProviderConfig } from '@ai2mhrig/shared';
import { config } from '../config.js';
import type { VideoGenerationAdapter, VideoGenerationResult } from './types.js';

function runLibTv(settings: LibTvProviderConfig, args: string[], timeoutMs: number): Promise<string> {
  return new Promise((resolve, reject) => {
    let stdoutText = '';
    let stderrText = '';
    const child = spawn(settings.cliPath, args, {
      cwd: config.repoRoot,
      env: {
        ...process.env,
        ...(settings.configDir ? { LIBTV_CONFIG_DIR: settings.configDir } : {})
      },
      windowsHide: true
    });

    const timer = setTimeout(() => {
      child.kill('SIGTERM');
      reject(new Error(`LibTV CLI 超时：${timeoutMs}ms`));
    }, timeoutMs);

    child.stdout.on('data', (data: Buffer) => {
      stdoutText += data.toString('utf8');
    });

    child.stderr.on('data', (data: Buffer) => {
      stderrText += data.toString('utf8');
    });

    child.on('error', (error) => {
      clearTimeout(timer);
      reject(error);
    });

    child.on('close', (code) => {
      clearTimeout(timer);
      if (code === 0) {
        resolve(stdoutText);
        return;
      }
      reject(new Error(`LibTV CLI 退出码 ${code ?? 'unknown'}：${stderrText || stdoutText}`));
    });
  });
}

function parseJson(stdout: string) {
  const objects: string[] = [];
  let depth = 0;
  let start = -1;
  let inString = false;
  let escaped = false;

  for (let index = 0; index < stdout.length; index += 1) {
    const char = stdout[index];

    if (inString) {
      if (escaped) {
        escaped = false;
      } else if (char === '\\') {
        escaped = true;
      } else if (char === '"') {
        inString = false;
      }
      continue;
    }

    if (char === '"') {
      inString = true;
      continue;
    }

    if (char === '{') {
      if (depth === 0) {
        start = index;
      }
      depth += 1;
      continue;
    }

    if (char === '}') {
      depth -= 1;
      if (depth === 0 && start >= 0) {
        objects.push(stdout.slice(start, index + 1));
        start = -1;
      }
    }
  }

  for (const candidate of objects.reverse()) {
    try {
      return JSON.parse(candidate) as Record<string, unknown>;
    } catch {
      // Try the previous JSON object.
    }
  }

  if (!objects.length) {
    throw new Error(`LibTV CLI 没有返回 JSON：${stdout.slice(0, 500)}`);
  }

  throw new Error(`LibTV CLI 返回了无法解析的 JSON：${stdout.slice(0, 500)}`);
}

function getProjectUuid(payload: Record<string, unknown>) {
  if (typeof payload.uuid === 'string') {
    return payload.uuid;
  }

  if (payload.projectMeta && typeof payload.projectMeta === 'object' && 'uuid' in payload.projectMeta) {
    const uuid = (payload.projectMeta as { uuid?: unknown }).uuid;
    if (typeof uuid === 'string') {
      return uuid;
    }
  }

  return '';
}

function findVideoUrl(value: unknown): string | null {
  if (!value) {
    return null;
  }

  if (typeof value === 'string' && /^https?:\/\/.+\.(mp4|mov|webm)(\?|$)/i.test(value)) {
    return value;
  }

  if (Array.isArray(value)) {
    for (const item of value) {
      const found = findVideoUrl(item);
      if (found) {
        return found;
      }
    }
  }

  if (typeof value === 'object') {
    for (const item of Object.values(value)) {
      const found = findVideoUrl(item);
      if (found) {
        return found;
      }
    }
  }

  return null;
}

async function downloadFile(url: string, outputPath: string) {
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`下载 LibTV 视频失败：HTTP ${response.status}`);
  }

  const buffer = Buffer.from(await response.arrayBuffer());
  await fs.writeFile(outputPath, buffer);
}

export class LibTvVideoAdapter implements VideoGenerationAdapter {
  constructor(private readonly settings: LibTvProviderConfig) {}

  async generate(job: JobRecord): Promise<VideoGenerationResult> {
    const timeoutMs = 1_800_000;
    const jobVideoDir = path.join(config.storage.videos, job.jobId);
    await fs.mkdir(jobVideoDir, { recursive: true });

    const logs = [
      `执行 LibTV CLI: ${this.settings.cliPath}`,
      `LibTV 生成配置：${job.input.modelName || this.settings.modelName} / ${job.input.aspectRatio || this.settings.ratio} / ${job.input.resolution || this.settings.resolution} / ${job.input.duration || this.settings.duration}s / sound=${this.settings.enableSound ? 'on' : 'off'}`
    ];

    let projectUuid = this.settings.projectUuid;
    if (!projectUuid) {
      const created = parseJson(
        await runLibTv(this.settings, ['project', 'create', `AI2MHrig ${job.jobId}`, '-d', 'AI2MHrig auto generated canvas'], timeoutMs)
      );
      projectUuid = getProjectUuid(created);
      if (!projectUuid) {
        throw new Error(`LibTV 创建画布后没有返回 uuid：${JSON.stringify(created)}`);
      }
      logs.push(`已创建 LibTV 画布：https://www.liblib.tv/canvas?projectId=${projectUuid}`);
    }

    await runLibTv(this.settings, ['project', 'use', projectUuid], timeoutMs);

    const imageNode = `参考图-${job.jobId}`;
    const videoNode = `图生视频-${job.jobId}`;
    await runLibTv(this.settings, ['upload', imageNode, '-t', 'image', '--resource', job.input.imagePath], timeoutMs);

    const output = await runLibTv(
      this.settings,
      [
        'node',
        'create',
        videoNode,
        '-t',
        'video',
        '--prompt',
        job.input.prompt,
        '--set',
        `model=${job.input.modelName || this.settings.modelName}`,
        '--set',
        `modeType=${this.settings.modeType}`,
        '--set',
        `count=${this.settings.count}`,
        '--set',
        `ratio=${job.input.aspectRatio || this.settings.ratio}`,
        '--set',
        `resolution=${job.input.resolution || this.settings.resolution}`,
        '--set',
        `duration=${job.input.duration || this.settings.duration}`,
        '--set',
        `enableSound=${this.settings.enableSound ? 'on' : 'off'}`,
        '--set',
        'searchEnabled=0',
        '--left',
        imageNode,
        '--run'
      ],
      timeoutMs
    );

    const payload = parseJson(output);
    const videoUrl = findVideoUrl(payload);
    if (!videoUrl) {
      throw new Error(`LibTV 任务完成但没有找到视频 URL：${JSON.stringify(payload).slice(0, 1200)}`);
    }

    const outputPath = path.join(jobVideoDir, 'libtv-output.mp4');
    await downloadFile(videoUrl, outputPath);
    logs.push(`LibTV 画布：https://www.liblib.tv/canvas?projectId=${projectUuid}`);

    return {
      videoPath: outputPath,
      videoUrl: `/media/videos/${job.jobId}/libtv-output.mp4`,
      logs
    };
  }
}
