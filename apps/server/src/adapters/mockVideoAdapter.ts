import fs from 'node:fs/promises';
import path from 'node:path';
import type { JobRecord } from '@ai2mhrig/shared';
import { config } from '../config.js';
import type { VideoGenerationAdapter, VideoGenerationResult } from './types.js';

const demoVideoSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="1280" height="720" viewBox="0 0 1280 720">
  <defs>
    <linearGradient id="bg" x1="0" x2="1" y1="0" y2="1">
      <stop offset="0%" stop-color="#111827"/>
      <stop offset="55%" stop-color="#4338ca"/>
      <stop offset="100%" stop-color="#06b6d4"/>
    </linearGradient>
  </defs>
  <rect width="1280" height="720" fill="url(#bg)"/>
  <circle cx="640" cy="305" r="96" fill="#f8fafc" opacity="0.92"/>
  <rect x="480" y="430" width="320" height="128" rx="64" fill="#f8fafc" opacity="0.9"/>
  <text x="640" y="635" text-anchor="middle" font-family="Arial, sans-serif" font-size="42" font-weight="700" fill="#ffffff">AI2MHrig Mock Video</text>
</svg>`;

export class MockVideoAdapter implements VideoGenerationAdapter {
  async generate(job: JobRecord): Promise<VideoGenerationResult> {
    const jobVideoDir = path.join(config.storage.videos, job.jobId);
    await fs.mkdir(jobVideoDir, { recursive: true });

    const svgPath = path.join(jobVideoDir, 'mock-video-preview.svg');
    await fs.writeFile(svgPath, demoVideoSvg, 'utf8');

    const manifestPath = path.join(jobVideoDir, 'mock-video.json');
    await fs.writeFile(
      manifestPath,
      JSON.stringify(
        {
          provider: 'mock',
          note: 'VIDEO_PROVIDER=mock creates a preview manifest instead of calling Jimeng CLI.',
          prompt: job.input.prompt,
          negativePrompt: job.input.negativePrompt,
          duration: job.input.duration,
          resolution: job.input.resolution,
          outputMode: job.input.outputMode
        },
        null,
        2
      ),
      'utf8'
    );

    await new Promise((resolve) => setTimeout(resolve, 800));

    return {
      videoPath: svgPath,
      videoUrl: `/media/videos/${job.jobId}/mock-video-preview.svg`,
      logs: [
        'Mock adapter 已生成预览占位图。',
        '将 VIDEO_PROVIDER 设置为 jimeng 后，可切换到真实即梦 CLI adapter。'
      ]
    };
  }
}
