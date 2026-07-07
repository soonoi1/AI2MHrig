import type { CreateJobRequest, CreateJobResponse, HealthResponse, JobRecord, JobsResponse } from '@ai2mhrig/shared';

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
