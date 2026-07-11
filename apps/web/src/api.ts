import type {
  CreateJobRequest,
  CreateJobResponse,
  HealthResponse,
  JobRecord,
  JobsResponse,
  ProviderSettings,
  ProviderSettingsResponse,
  SourceVideoAsset,
  SourceVideoMetadataInput,
  SourceVideoResponse,
  SourceVideosResponse
} from '@ai2mhrig/shared';

const API_ROOT = '/api';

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

function appendMetadata(formData: FormData, metadata: SourceVideoMetadataInput) {
  Object.entries(metadata).forEach(([key, value]) => {
    if (value === undefined || value === '') {
      return;
    }
    formData.set(key, Array.isArray(value) ? value.join(',') : String(value));
  });
}
