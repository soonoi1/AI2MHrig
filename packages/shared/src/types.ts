export type JobStatus =
  | 'pending'
  | 'generating_video'
  | 'video_ready'
  | 'converting_ue'
  | 'completed'
  | 'failed';

export type OutputMode = 'face' | 'body' | 'face_and_body';

export type PipelineStageKey = 'video' | 'ue_validation' | 'ue_automation';

export interface StageState {
  key: PipelineStageKey;
  title: string;
  status: 'ready' | 'running' | 'done' | 'reserved' | 'failed';
  description: string;
}

export interface CreateJobRequest {
  prompt: string;
  negativePrompt?: string;
  character?: string;
  action?: string;
  expression?: string;
  camera?: string;
  style?: string;
  duration: number;
  resolution: string;
  seed?: string;
  outputMode: OutputMode;
}

export interface JobInput extends CreateJobRequest {
  imagePath: string;
  imageUrl: string;
}

export interface JobOutputs {
  videoPath?: string;
  videoUrl?: string;
  ueTargetFolder: string;
  faceAssets: string[];
  bodyAssets: string[];
  sequenceAssets: string[];
}

export interface JobRecord {
  jobId: string;
  status: JobStatus;
  createdAt: string;
  updatedAt: string;
  input: JobInput;
  outputs: JobOutputs;
  stages: StageState[];
  logs: string[];
  error: string | null;
}

export interface CreateJobResponse {
  job: JobRecord;
}

export interface JobsResponse {
  jobs: JobRecord[];
}

export interface HealthResponse {
  ok: boolean;
  provider: string;
}
