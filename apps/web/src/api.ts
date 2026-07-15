import type {
  ConversionCapabilitiesResponse,
  ConversionJob,
  ConversionJobResponse,
  ConversionJobsResponse,
  CreateJobRequest,
  CreateJobResponse,
  CreateConversionRequest,
  GenerateReferenceImagesRequest,
  GenerateReferenceImagesResponse,
  HealthResponse,
  JobRecord,
  JobsResponse,
  MotionAsset,
  MotionAssetResponse,
  MotionAssetsResponse,
  MotionAssetType,
  ManagedPromptPreset,
  ManagedPromptPresetsResponse,
  PromptAgentGenerateRequest,
  PromptAgentGenerateResponse,
  PromptAgentStatus,
  ProviderSettings,
  ProviderSettingsResponse,
  ReferenceImageAsset,
  ReferenceImageMetadataInput,
  ReferenceImageResponse,
  ReferenceImagesResponse,
  SourceVideoAsset,
  SourceVideoMetadataInput,
  SourceVideoResponse,
  SourceVideosResponse
} from '@ai2mhrig/shared';

const API_ROOT = '/api';

export async function getPromptAgentStatus(): Promise<PromptAgentStatus> {
  const response = await fetch(`${API_ROOT}/prompt-agent/status`);
  if (!response.ok) throw new Error('提示词助手状态读取失败');
  return response.json() as Promise<PromptAgentStatus>;
}

export async function listManagedPromptPresets(): Promise<ManagedPromptPreset[]> {
  const response = await fetch(`${API_ROOT}/prompt-agent/presets`);
  if (!response.ok) throw new Error('自定义预设加载失败');
  return ((await response.json()) as ManagedPromptPresetsResponse).presets;
}

export async function generateManagedPromptPresets(input: PromptAgentGenerateRequest): Promise<PromptAgentGenerateResponse> {
  const response = await fetch(`${API_ROOT}/prompt-agent/generate`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(input)
  });
  if (!response.ok) {
    const payload = (await response.json().catch(() => null)) as { error?: string } | null;
    throw new Error(payload?.error ?? '提示词助手生成失败');
  }
  return response.json() as Promise<PromptAgentGenerateResponse>;
}

export async function getHealth(): Promise<HealthResponse> {
  const response = await fetch(`${API_ROOT}/health`);
  if (!response.ok) {
    throw new Error('服务健康检查失败');
  }
  return response.json() as Promise<HealthResponse>;
}

export async function listJobs(): Promise<JobRecord[]> {
  const response = await fetch(`${API_ROOT}/jobs`);
  if (!response.ok) {
    throw new Error('任务列表加载失败');
  }
  const payload = (await response.json()) as JobsResponse;
  return payload.jobs;
}

export async function getJob(jobId: string): Promise<JobRecord> {
  const response = await fetch(`${API_ROOT}/jobs/${jobId}`);
  if (!response.ok) {
    throw new Error('任务详情加载失败');
  }
  const payload = (await response.json()) as CreateJobResponse;
  return payload.job;
}

export async function createJob(input: CreateJobRequest, image: File): Promise<JobRecord> {
  const formData = new FormData();
  formData.set('image', image);

  Object.entries(input).forEach(([key, value]) => {
    if (value !== undefined && value !== '') {
      formData.set(key, String(value));
    }
  });

  const response = await fetch(`${API_ROOT}/jobs`, {
    method: 'POST',
    body: formData
  });

  if (!response.ok) {
    const payload = (await response.json().catch(() => null)) as { error?: string } | null;
    throw new Error(payload?.error ?? '任务创建失败');
  }

  const payload = (await response.json()) as CreateJobResponse;
  return payload.job;
}

export async function listConversionJobs(): Promise<ConversionJob[]> {
  const response = await fetch(`${API_ROOT}/conversions`);
  if (!response.ok) {
    throw new Error('转换任务列表加载失败');
  }
  const payload = (await response.json()) as ConversionJobsResponse;
  return payload.jobs;
}

export async function getConversionJob(jobId: string): Promise<ConversionJob> {
  const response = await fetch(`${API_ROOT}/conversions/${jobId}`);
  if (!response.ok) {
    throw new Error('转换任务详情加载失败');
  }
  const payload = (await response.json()) as ConversionJobResponse;
  return payload.job;
}

export async function getConversionCapabilities(): Promise<ConversionCapabilitiesResponse> {
  const response = await fetch(`${API_ROOT}/conversions/capabilities`);
  if (!response.ok) {
    throw new Error('UE 5.8 环境检查失败');
  }
  return response.json() as Promise<ConversionCapabilitiesResponse>;
}

export async function createConversion(input: CreateConversionRequest): Promise<ConversionJob> {
  const response = await fetch(`${API_ROOT}/conversions`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input)
  });
  if (!response.ok) {
    const payload = (await response.json().catch(() => null)) as { error?: string } | null;
    throw new Error(payload?.error ?? '转换任务创建失败');
  }
  const payload = (await response.json()) as ConversionJobResponse;
  return payload.job;
}

export async function retryConversion(jobId: string): Promise<ConversionJob> {
  const response = await fetch(`${API_ROOT}/conversions/${jobId}/retry`, { method: 'POST' });
  if (!response.ok) {
    const payload = (await response.json().catch(() => null)) as { error?: string } | null;
    throw new Error(payload?.error ?? '转换任务重试失败');
  }
  const payload = (await response.json()) as ConversionJobResponse;
  return payload.job;
}

export async function openConversionOutput(jobId: string): Promise<void> {
  const response = await fetch(`${API_ROOT}/conversions/${jobId}/open-output`, { method: 'POST' });
  if (!response.ok) {
    const payload = (await response.json().catch(() => null)) as { error?: string } | null;
    throw new Error(payload?.error ?? '打开转换输出失败');
  }
}

export async function listMotionAssets(): Promise<MotionAsset[]> {
  const response = await fetch(`${API_ROOT}/motion-assets`);
  if (!response.ok) {
    throw new Error('动作资产库加载失败');
  }
  const payload = (await response.json()) as MotionAssetsResponse;
  return payload.assets;
}

export async function uploadMotionAsset(input: {
  file: File;
  name: string;
  englishName: string;
  motionType: MotionAssetType;
  notes: string;
  characterId?: string;
  characterName?: string;
  stateTag?: string;
  previewVideo?: File | null;
}): Promise<MotionAsset> {
  const formData = new FormData();
  formData.set('skeletonFile', input.file);
  formData.set('name', input.name);
  formData.set('englishName', input.englishName);
  formData.set('motionType', input.motionType);
  formData.set('notes', input.notes);
  formData.set('characterId', input.characterId ?? '');
  formData.set('characterName', input.characterName ?? '');
  formData.set('stateTag', input.stateTag ?? '');
  if (input.previewVideo) {
    formData.set('previewVideo', input.previewVideo);
  }
  const response = await fetch(`${API_ROOT}/motion-assets/upload`, {
    method: 'POST',
    body: formData
  });
  if (!response.ok) {
    const payload = (await response.json().catch(() => null)) as { error?: string } | null;
    throw new Error(payload?.error ?? '骨骼文件导入失败');
  }
  const payload = (await response.json()) as MotionAssetResponse;
  return payload.asset;
}

export async function openMotionAssetFolder(assetId: string): Promise<void> {
  const response = await fetch(`${API_ROOT}/motion-assets/${assetId}/open-folder`, { method: 'POST' });
  if (!response.ok) {
    const payload = (await response.json().catch(() => null)) as { error?: string } | null;
    throw new Error(payload?.error ?? '打开动作资产文件夹失败');
  }
}

export async function downloadMotionAssets(assetIds: string[]): Promise<Blob> {
  const response = await fetch(`${API_ROOT}/motion-assets/batch-download`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ assetIds })
  });
  if (!response.ok) {
    const payload = (await response.json().catch(() => null)) as { error?: string } | null;
    throw new Error(payload?.error ?? '批量下载骨骼失败');
  }
  return response.blob();
}

export async function getProviderSettings(): Promise<ProviderSettings> {
  const response = await fetch(`${API_ROOT}/provider-settings`);
  if (!response.ok) {
    throw new Error('平台配置加载失败');
  }
  const payload = (await response.json()) as ProviderSettingsResponse;
  return payload.settings;
}

export async function saveProviderSettings(settings: ProviderSettings): Promise<ProviderSettings> {
  const response = await fetch(`${API_ROOT}/provider-settings`, {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/json'
    },
    body: JSON.stringify(settings)
  });

  if (!response.ok) {
    throw new Error('平台配置保存失败');
  }

  const payload = (await response.json()) as ProviderSettingsResponse;
  return payload.settings;
}

export async function listSourceVideos(): Promise<SourceVideoAsset[]> {
  const response = await fetch(`${API_ROOT}/source-videos`);
  if (!response.ok) {
    throw new Error('源视频素材加载失败');
  }
  const payload = (await response.json()) as SourceVideosResponse;
  return payload.assets;
}

export async function uploadSourceVideo(file: File, metadata: SourceVideoMetadataInput): Promise<SourceVideoAsset> {
  const formData = new FormData();
  formData.set('video', file);
  appendMetadata(formData, metadata);

  const response = await fetch(`${API_ROOT}/source-videos/upload`, {
    method: 'POST',
    body: formData
  });

  if (!response.ok) {
    const payload = (await response.json().catch(() => null)) as { error?: string } | null;
    throw new Error(payload?.error ?? '视频上传失败');
  }

  const payload = (await response.json()) as SourceVideoResponse;
  return payload.asset;
}

export async function importSourceVideo(filePath: string, metadata: SourceVideoMetadataInput, copyToLibrary: boolean): Promise<SourceVideoAsset> {
  const response = await fetch(`${API_ROOT}/source-videos/import`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      ...metadata,
      filePath,
      copyToLibrary
    })
  });

  if (!response.ok) {
    const payload = (await response.json().catch(() => null)) as { error?: string } | null;
    throw new Error(payload?.error ?? '视频路径导入失败');
  }

  const payload = (await response.json()) as SourceVideoResponse;
  return payload.asset;
}

export async function updateSourceVideo(assetId: string, metadata: SourceVideoMetadataInput): Promise<SourceVideoAsset> {
  const response = await fetch(`${API_ROOT}/source-videos/${assetId}`, {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json'
    },
    body: JSON.stringify(metadata)
  });

  if (!response.ok) {
    throw new Error('素材信息保存失败');
  }

  const payload = (await response.json()) as SourceVideoResponse;
  return payload.asset;
}

export async function openSourceVideoFolder(assetId: string): Promise<void> {
  const response = await fetch(`${API_ROOT}/source-videos/${assetId}/open-folder`, {
    method: 'POST'
  });
  if (!response.ok) {
    throw new Error('打开资源管理器失败');
  }
}

export async function listReferenceImages(): Promise<ReferenceImageAsset[]> {
  const response = await fetch(`${API_ROOT}/reference-images`);
  if (!response.ok) {
    throw new Error('人物镜头图库加载失败');
  }
  const payload = (await response.json()) as ReferenceImagesResponse;
  return payload.assets;
}

export async function generateReferenceImages(input: GenerateReferenceImagesRequest): Promise<GenerateReferenceImagesResponse> {
  const response = await fetch(`${API_ROOT}/reference-images/generate`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json'
    },
    body: JSON.stringify(input)
  });

  if (!response.ok) {
    const payload = (await response.json().catch(() => null)) as { error?: string } | null;
    throw new Error(payload?.error ?? '人物镜头图生成失败');
  }

  return response.json() as Promise<GenerateReferenceImagesResponse>;
}

export async function uploadReferenceImage(file: File, metadata: ReferenceImageMetadataInput): Promise<ReferenceImageAsset> {
  const formData = new FormData();
  formData.set('image', file);
  appendMetadata(formData, metadata);

  const response = await fetch(`${API_ROOT}/reference-images/upload`, {
    method: 'POST',
    body: formData
  });

  if (!response.ok) {
    const payload = (await response.json().catch(() => null)) as { error?: string } | null;
    throw new Error(payload?.error ?? '人物镜头图上传失败');
  }

  const payload = (await response.json()) as ReferenceImageResponse;
  return payload.asset;
}

export async function importReferenceImage(filePath: string, metadata: ReferenceImageMetadataInput, copyToLibrary: boolean): Promise<ReferenceImageAsset> {
  const response = await fetch(`${API_ROOT}/reference-images/import`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      ...metadata,
      filePath,
      copyToLibrary
    })
  });

  if (!response.ok) {
    const payload = (await response.json().catch(() => null)) as { error?: string } | null;
    throw new Error(payload?.error ?? '人物镜头图路径导入失败');
  }

  const payload = (await response.json()) as ReferenceImageResponse;
  return payload.asset;
}

export async function updateReferenceImage(assetId: string, metadata: ReferenceImageMetadataInput): Promise<ReferenceImageAsset> {
  const response = await fetch(`${API_ROOT}/reference-images/${assetId}`, {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json'
    },
    body: JSON.stringify(metadata)
  });

  if (!response.ok) {
    throw new Error('人物镜头图信息保存失败');
  }

  const payload = (await response.json()) as ReferenceImageResponse;
  return payload.asset;
}

export async function deleteReferenceImage(assetId: string): Promise<ReferenceImageAsset> {
  const response = await fetch(`${API_ROOT}/reference-images/${assetId}`, {
    method: 'DELETE'
  });

  if (!response.ok) {
    throw new Error('人物镜头图删除失败');
  }

  const payload = (await response.json()) as ReferenceImageResponse;
  return payload.asset;
}

export async function openReferenceImageFolder(assetId: string): Promise<void> {
  const response = await fetch(`${API_ROOT}/reference-images/${assetId}/open-folder`, {
    method: 'POST'
  });
  if (!response.ok) {
    throw new Error('打开资源管理器失败');
  }
}

function appendMetadata(formData: FormData, metadata: SourceVideoMetadataInput | ReferenceImageMetadataInput) {
  Object.entries(metadata).forEach(([key, value]) => {
    if (value === undefined || value === '') {
      return;
    }
    formData.set(key, Array.isArray(value) ? value.join(',') : String(value));
  });
}
