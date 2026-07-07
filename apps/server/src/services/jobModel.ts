import type { CreateJobRequest, JobRecord, JobStatus, StageState } from '@ai2mhrig/shared';

export function createStages(): StageState[] {
  return [
    {
      key: 'video',
      title: '阶段一：图片生成视频',
      status: 'ready',
      description: '已接入 Web 上传、任务创建和视频生成 adapter。'
    },
    {
      key: 'ue_validation',
      title: '阶段二：UE5.8 手动验证',
      status: 'reserved',
      description: '预留：后续记录 UE5.8 视频转 MetaHuman 面部/身体资产的手动验证结果。'
    },
    {
      key: 'ue_automation',
      title: '阶段三：UE 自动化桥接',
      status: 'reserved',
      description: '预留：后续通过 Unreal Python、Commandlet 或插件自动导入并转换资产。'
    }
  ];
}

export function createJobRecord(params: {
  jobId: string;
  request: CreateJobRequest;
  imagePath: string;
  imageUrl: string;
  now: string;
}): JobRecord {
  return {
    jobId: params.jobId,
    status: 'pending',
    createdAt: params.now,
    updatedAt: params.now,
    input: {
      ...params.request,
      imagePath: params.imagePath,
      imageUrl: params.imageUrl
    },
    outputs: {
      ueTargetFolder: `/Game/AI2MH/Generated/${params.jobId}`,
      faceAssets: [],
      bodyAssets: [],
      sequenceAssets: []
    },
    stages: createStages(),
    logs: ['任务已创建，等待视频生成。'],
    error: null
  };
}

export function withStatus(job: JobRecord, status: JobStatus, message: string): JobRecord {
  const stages = job.stages.map((stage) => {
    if (stage.key !== 'video') {
      return stage;
    }

    if (status === 'generating_video') {
      return { ...stage, status: 'running' as const };
    }

    if (status === 'video_ready' || status === 'completed') {
      return { ...stage, status: 'done' as const };
    }

    if (status === 'failed') {
      return { ...stage, status: 'failed' as const };
    }

    return stage;
  });

  return {
    ...job,
    status,
    updatedAt: new Date().toISOString(),
    stages,
    logs: [...job.logs, message]
  };
}
