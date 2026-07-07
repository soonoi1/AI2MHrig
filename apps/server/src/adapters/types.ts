import type { JobRecord } from '@ai2mhrig/shared';

export interface VideoGenerationResult {
  videoPath: string;
  videoUrl: string;
  logs: string[];
}

export interface VideoGenerationAdapter {
  generate(job: JobRecord): Promise<VideoGenerationResult>;
}
