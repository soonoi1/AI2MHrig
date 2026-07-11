import { spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import type { GenerateReferenceImagesRequest, LibTvProviderConfig, ReferenceImageMetadataInput } from '@ai2mhrig/shared';
import { config } from '../config.js';

type GeneratedReferenceImage = {
  imagePath: string;
  prompt: string;
  negativePrompt?: string;
};

type LibTvSchemaPayload = {
  schema?: {
    properties?: Record<string, unknown>;
    config?: {
      settings?: unknown;
      advancedSettings?: unknown;
    };
  };
};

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

function flattenSettingKeys(settings: unknown): string[] {
  if (Array.isArray(settings)) {
    return settings.flatMap((item) => (typeof item === 'string' ? [item] : []));
  }

  if (settings && typeof settings === 'object') {
    return Object.values(settings).flatMap((item) => flattenSettingKeys(item));
  }

  return [];
}

function schemaAllows(schemaPayload: LibTvSchemaPayload, key: string) {
  const properties = schemaPayload.schema?.properties ?? {};
  const settings = flattenSettingKeys(schemaPayload.schema?.config?.settings);
  const advancedSettings = flattenSettingKeys(schemaPayload.schema?.config?.advancedSettings);
  return key in properties || settings.includes(key) || advancedSettings.includes(key);
}

function findImageUrls(value: unknown, urls = new Set<string>()): string[] {
  if (!value) {
    return [...urls];
  }

  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (/^https?:\/\/.+/i.test(trimmed) && /\.(png|jpe?g|webp|gif)(\?|$)/i.test(trimmed)) {
      urls.add(trimmed);
    }
    return [...urls];
  }

  if (Array.isArray(value)) {
    for (const item of value) {
      findImageUrls(item, urls);
    }
    return [...urls];
  }

  if (typeof value === 'object') {
    for (const item of Object.values(value)) {
      findImageUrls(item, urls);
    }
  }

  return [...urls];
}

function extensionFromUrl(url: string) {
  const match = url.match(/\.(png|jpe?g|webp|gif)(?:\?|$)/i);
  if (!match) {
    return '.png';
  }
  const ext = match[1].toLowerCase();
  return ext === 'jpeg' ? '.jpg' : `.${ext}`;
}

async function downloadFile(url: string, outputPath: string) {
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`下载 LibTV 图片失败：HTTP ${response.status}`);
  }

  const buffer = Buffer.from(await response.arrayBuffer());
  await fs.writeFile(outputPath, buffer);
}

function shotTypeLabel(value?: string) {
  const labels: Record<string, string> = {
    face: '面部特写',
    portrait: '头像',
    half_body: '半身像',
    full_body: '全身像'
  };
  return labels[value || 'face'] ?? '面部特写';
}

function buildPrompt(metadata: ReferenceImageMetadataInput) {
  const shotType = shotTypeLabel(metadata.shotType);
  const isFullBody = metadata.shotType === 'full_body';
  const isChild = /\b(10|15)岁\b/.test(metadata.ageGroup ?? '');
  return [
    '生成一张用于后续数字人视频驱动的人物参考照片。',
    `人物设定：${metadata.ageGroup || '25岁'}，${metadata.ethnicity || '东亚'}，${metadata.gender || '女性'}，${metadata.skinTone || '自然浅肤'}，${metadata.faceShape || '鹅蛋脸'}，${metadata.hairStyle || '中长直发'}，${metadata.hairColor || '黑色'}。`,
    `镜头与构图：${shotType}，${metadata.camera || '正脸固定镜头'}，${isFullBody ? '全身完整入镜，手脚不要裁切，姿态稳定。' : '脸部清晰，五官对称，头部不要被遮挡。'}`,
    `服装与背景：${metadata.clothing || '纯色上衣'}，${metadata.background || '纯灰背景'}，${metadata.lighting || '柔和棚灯'}。`,
    `风格：${metadata.style || '写实棚拍'}，真实人像质感，身份稳定，适合继续生成 4 秒左右的 AI 视频并提取数字人骨骼动作。`,
    isChild ? '年龄表现要自然端正，普通日常服装，不能性感化。' : '',
    '不要多人，不要文字水印，不要墨镜，不要帽子，不要遮挡脸部，不要夸张表情，不要复杂背景，不要畸形手指。'
  ]
    .filter(Boolean)
    .join('\n');
}

function buildSetArgs(schemaPayload: LibTvSchemaPayload, request: GenerateReferenceImagesRequest, settings: LibTvProviderConfig) {
  const args = ['--set', `model=${request.modelName || settings.imageModelName || 'Lib Image'}`];
  const fieldValues: Record<string, string | number | undefined> = {
    quality: request.quality || settings.imageQuality,
    resolution: request.resolution || settings.imageResolution,
    ratio: request.ratio || settings.imageRatio,
    count: request.count || settings.imageCount
  };

  for (const [key, value] of Object.entries(fieldValues)) {
    if (value === undefined || value === '' || !schemaAllows(schemaPayload, key)) {
      continue;
    }
    args.push('--set', `${key}=${value}`);
  }

  return args;
}

export async function generateReferenceImagesWithLibTv(params: {
  request: GenerateReferenceImagesRequest;
  settings: LibTvProviderConfig;
}): Promise<{ images: GeneratedReferenceImage[]; logs: string[] }> {
  const timeoutMs = 1_800_000;
  const request = params.request;
  const prompt = request.prompt?.trim() || buildPrompt(request);
  const negativePrompt = request.negativePrompt?.trim() || undefined;
  const modelName = request.modelName || params.settings.imageModelName || 'Lib Image';
  const logs = [
    `执行 LibTV CLI: ${params.settings.cliPath}`,
    `图片模型：${modelName}，比例：${request.ratio || params.settings.imageRatio}，数量：${request.count || params.settings.imageCount}`
  ];

  let projectUuid = params.settings.projectUuid;
  if (!projectUuid) {
    const created = parseJson(
      await runLibTv(params.settings, ['project', 'create', `AI2MHrig 人物镜头图库 ${randomUUID().slice(0, 8)}`, '-d', 'AI2MHrig reference image library'], timeoutMs)
    );
    projectUuid = getProjectUuid(created);
    if (!projectUuid) {
      throw new Error(`LibTV 创建画布后没有返回 uuid：${JSON.stringify(created)}`);
    }
  }

  await runLibTv(params.settings, ['project', 'use', projectUuid], timeoutMs);

  const schemaPayload = parseJson(await runLibTv(params.settings, ['model', modelName], timeoutMs)) as LibTvSchemaPayload;
  const nodeName = `人物镜头图-${new Date().toISOString().replace(/[-:TZ.]/g, '').slice(0, 14)}-${randomUUID().slice(0, 6)}`;
  const output = await runLibTv(
    params.settings,
    [
      'node',
      'create',
      nodeName,
      '-t',
      'image',
      '--prompt',
      prompt,
      ...buildSetArgs(schemaPayload, request, params.settings),
      '--run'
    ],
    timeoutMs
  );

  const payload = parseJson(output);
  const imageUrls = findImageUrls(payload);
  if (!imageUrls.length) {
    throw new Error(`LibTV 图片生成完成但没有找到图片 URL：${JSON.stringify(payload).slice(0, 1200)}`);
  }

  const batchDir = path.join(config.storage.referenceImages, `libtv-${new Date().toISOString().replace(/[-:TZ.]/g, '').slice(0, 14)}-${randomUUID().slice(0, 8)}`);
  await fs.mkdir(batchDir, { recursive: true });

  const images: GeneratedReferenceImage[] = [];
  for (const [index, url] of imageUrls.entries()) {
    const imagePath = path.join(batchDir, `reference-${index + 1}${extensionFromUrl(url)}`);
    await downloadFile(url, imagePath);
    images.push({ imagePath, prompt, negativePrompt });
  }

  logs.push(`LibTV 画布：https://www.liblib.tv/canvas?projectId=${projectUuid}`);
  logs.push(`已下载 ${images.length} 张人物参考图。`);

  return { images, logs };
}
