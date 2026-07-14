import { spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import type { JimengProviderConfig, JobRecord } from '@ai2mhrig/shared';
import { config } from '../config.js';
import type { VideoGenerationAdapter, VideoGenerationResult } from './types.js';

function quoteForShell(value: string) {
  return `"${value.replace(/"/g, '\\"')}"`;
}

function activeAccountEnv(settings: JimengProviderConfig): NodeJS.ProcessEnv {
  const active = settings.accounts.find((account) => account.id === settings.activeAccountId);
  if (!active?.configDir) {
    return {};
  }

  return {
    DREAMINA_CONFIG_DIR: active.configDir,
    JIMENG_CONFIG_DIR: active.configDir
  };
}

async function downloadFile(url: string, outputPath: string) {
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`下载即梦视频失败：HTTP ${response.status}`);
  }

  const buffer = Buffer.from(await response.arrayBuffer());
  await fs.writeFile(outputPath, buffer);
}

function parseDreaminaOutput(stdout: string) {
  const firstBrace = stdout.indexOf('{');
  const lastBrace = stdout.lastIndexOf('}');
  if (firstBrace < 0 || lastBrace < firstBrace) {
    throw new Error(`即梦 CLI 没有返回 JSON：${stdout.slice(0, 500)}`);
  }

  return JSON.parse(stdout.slice(firstBrace, lastBrace + 1)) as {
    submit_id?: string;
    gen_status?: string;
    credit_count?: number;
    result_json?: {
      videos?: Array<{
        video_url?: string;
        fps?: number;
        width?: number;
        height?: number;
        duration?: number;
        format?: string;
      }>;
    };
  };
}

export class JimengVideoAdapter implements VideoGenerationAdapter {
  constructor(private readonly settings: JimengProviderConfig) {}

  async generate(job: JobRecord): Promise<VideoGenerationResult> {
    const jobVideoDir = path.join(config.storage.videos, job.jobId);
    await fs.mkdir(jobVideoDir, { recursive: true });

    const args = [
      'image2video',
      '--image',
      job.input.imagePath,
      '--prompt',
      job.input.prompt,
      '--duration',
      String(job.input.duration || this.settings.duration),
      '--video_resolution',
      job.input.resolution || this.settings.videoResolution,
      '--model_version',
      job.input.modelName || this.settings.modelVersion,
      '--poll',
      '240'
    ];

    const logs = [
      `执行即梦 CLI: ${this.settings.cliPath} ${args.join(' ')}`,
      `即梦生成配置：${job.input.modelName || this.settings.modelVersion} / ${job.input.resolution || this.settings.videoResolution} / 比例跟随输入图片 / ${job.input.duration || this.settings.duration}s`
    ];

    const stdout = await new Promise<string>((resolve, reject) => {
      let stdoutText = '';
      let stderrText = '';
      const env = {
        ...process.env,
        ...activeAccountEnv(this.settings)
      };

      const child = this.settings.shell
        ? spawn(this.settings.shell, ['-lc', `${quoteForShell(this.settings.cliPath)} ${args.map(quoteForShell).join(' ')}`], {
            cwd: config.repoRoot,
            env,
            windowsHide: true
          })
        : spawn(this.settings.cliPath, args, {
            cwd: config.repoRoot,
            env,
            windowsHide: true
          });

      const timer = setTimeout(() => {
        child.kill('SIGTERM');
        reject(new Error(`即梦 CLI 超时：${this.settings.timeoutMs}ms`));
      }, this.settings.timeoutMs);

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
          if (stderrText.trim()) {
            logs.push(stderrText.trim());
          }
          resolve(stdoutText);
          return;
        }
        reject(new Error(`即梦 CLI 退出码 ${code ?? 'unknown'}：${stderrText || stdoutText}`));
      });
    });

    const payload = parseDreaminaOutput(stdout);
    const video = payload.result_json?.videos?.[0];
    if (!video?.video_url) {
      throw new Error(`即梦任务没有返回视频地址：${stdout.slice(0, 1000)}`);
    }

    const outputPath = path.join(jobVideoDir, 'dreamina-output.mp4');
    await downloadFile(video.video_url, outputPath);
    logs.push(`即梦任务 ${payload.submit_id ?? 'unknown'} 完成。`);
    if (typeof payload.credit_count === 'number') {
      logs.push(`本次消耗 credit：${payload.credit_count}`);
    }

    return {
      videoPath: outputPath,
      videoUrl: `/media/videos/${job.jobId}/dreamina-output.mp4`,
      logs
    };
  }
}
