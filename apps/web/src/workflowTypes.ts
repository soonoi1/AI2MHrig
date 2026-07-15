import type { Edge, Node } from '@xyflow/react';

export type WorkflowKind =
  | 'person-tags'
  | 'image-generator'
  | 'local-image'
  | 'image-assets'
  | 'image-crop'
  | 'video-prompt'
  | 'video-generator'
  | 'local-video'
  | 'video-assets'
  | 'video-tags'
  | 'face-blend'
  | 'ue-conversion'
  | 'motion-output'
  | 'motion-assets';
  

export type WorkflowDataType = 'image' | 'video' | 'prompt' | 'blend' | 'motion' | 'config';
export type WorkflowRunState = 'idle' | 'running' | 'success' | 'error' | 'stale' | 'skipped';
export type WorkflowPreviewKind = 'image' | 'video' | 'motion';
export type WorkflowConfigValue = string | number | boolean;

export interface WorkflowResult {
  type: WorkflowDataType;
  id?: string;
  name: string;
  url?: string;
  previewKind?: WorkflowPreviewKind;
  sourceId?: string;
  jobId?: string;
}

export interface WorkflowNodeData extends Record<string, unknown> {
  kind: WorkflowKind;
  label: string;
  category: string;
  description: string;
  accent: string;
  tone: 'asset' | 'generate' | 'parameter' | 'process' | 'manage' | 'convert' | 'output';
  outputType?: WorkflowDataType;
  inputTypes: WorkflowDataType[];
  config: Record<string, WorkflowConfigValue>;
  runState: WorkflowRunState;
  progress: number;
  error?: string;
  cacheKey?: string;
  result?: WorkflowResult;
  assetPreview?: WorkflowResult;
  assetCount?: number;
  metricKey?: keyof WorkflowMetrics;
  onRun?: (nodeId: string) => void;
  onQuickConfig?: (nodeId: string, key: string, value: WorkflowConfigValue) => void;
}

export type WorkflowNode = Node<WorkflowNodeData, 'workflow'>;

export interface WorkflowSnapshot {
  nodes: WorkflowNode[];
  edges: Edge[];
}

export interface WorkflowMetrics {
  referenceImages: number;
  sourceVideos: number;
  conversions: number;
  motionAssets: number;
}

export interface NodeTemplate {
  kind: WorkflowKind;
  label: string;
  category: string;
  description: string;
  accent: string;
  tone: WorkflowNodeData['tone'];
  outputType?: WorkflowDataType;
  inputTypes: WorkflowDataType[];
  config: Record<string, WorkflowConfigValue>;
  metricKey?: keyof WorkflowMetrics;
}

export const dataTypeLabels: Record<WorkflowDataType, string> = {
  image: '图片',
  video: '视频',
  prompt: '提示词',
  blend: '融合设置',
  motion: '骨骼动作',
  config: '人物参数'
};

export const runStateLabels: Record<WorkflowRunState, string> = {
  idle: '等待运行',
  running: '正在运行',
  success: '运行完成',
  error: '运行失败',
  stale: '参数已变化',
  skipped: '使用缓存'
};

export const nodeTemplates: NodeTemplate[] = [
  {
    kind: 'person-tags', label: '人物分类标签', category: '人物参数', accent: '#facc15', tone: 'parameter', outputType: 'config', inputTypes: [],
    description: '设置年龄、族裔、性别、发型、镜头和服装。',
    config: { shotType: 'portrait', ageGroup: '25岁', gender: '女性', ethnicity: '东亚', skinTone: '自然浅肤', hairStyle: '中长直发', hairColor: '黑色', faceShape: '鹅蛋脸', bodyType: '标准', style: '写实棚拍', camera: '正脸固定镜头', lighting: '柔和棚灯', clothing: '纯色上衣', background: '纯灰背景' }
  },
  {
    kind: 'image-generator', label: '人物图片生成', category: '生成节点', accent: '#8b5cf6', tone: 'generate', outputType: 'image', inputTypes: ['config'], metricKey: 'referenceImages',
    description: '使用 LibTV 模型生成面部、半身或全身参考图。',
    config: { prompt: '生成适合数字人视频驱动的写实人物参考图，身份稳定，五官清晰，干净背景。', negativePrompt: '多人，遮挡，模糊，畸形，夸张妆容，复杂背景', modelName: 'Lib Image', ratio: '1:1', quality: 'medium', resolution: '2K', count: 1 }
  },
  {
    kind: 'local-image', label: '图片素材', category: '资产节点', accent: '#38bdf8', tone: 'asset', outputType: 'image', inputTypes: [], metricKey: 'referenceImages',
    description: '从人物镜头图库选择一张已有图片。', config: { assetId: '' }
  },
  {
    kind: 'image-assets', label: '图片资产库', category: '资产节点', accent: '#38bdf8', tone: 'asset', outputType: 'image', inputTypes: [], metricKey: 'referenceImages',
    description: '直接调用标准工作台中已经生成或导入的人物图片。', config: { assetId: '' }
  },
  {
    kind: 'image-crop', label: '图片比例裁切', category: '处理节点', accent: '#14b8a6', tone: 'process', outputType: 'image', inputTypes: ['image'],
    description: '按目标比例居中裁切参考图。', config: { ratio: '1:1', quality: 92 }
  },
  {
    kind: 'video-prompt', label: '视频提示词', category: '人物参数', accent: '#facc15', tone: 'parameter', outputType: 'prompt', inputTypes: [],
    description: '设置动作、镜头、情绪和循环要求。',
    config: { presetCategory: 'face-idle', presetId: '', prompt: '基于参考图生成约 4 秒的数字人驱动视频。人物身份稳定，固定镜头，自然呼吸和轻微眨眼，动作结束回到接近开头的姿态。', negativePrompt: '镜头切换，镜头缩放，画面抖动，身份漂移，脸部变形，身体扭曲，运动模糊', action: '中性待机眨眼循环', expression: '中性平静', camera: '固定正面镜头', outputMode: 'face' }
  },
  {
    kind: 'video-generator', label: 'AI 视频生成', category: '生成节点', accent: '#8b5cf6', tone: 'generate', outputType: 'video', inputTypes: ['image', 'prompt'],
    description: '选择即梦或 LibTV 平台、模型、时长和清晰度。',
    config: { provider: 'libtv', modelName: 'Seedance 2.0 Mini', duration: 4, resolution: '480p', aspectRatio: '1:1', estimatedCost: '预估低消耗', outputMode: 'face' }
  },
  {
    kind: 'local-video', label: '视频素材', category: '资产节点', accent: '#38bdf8', tone: 'asset', outputType: 'video', inputTypes: [], metricKey: 'sourceVideos',
    description: '从源视频素材库选择已有视频。', config: { assetId: '' }
  },
  {
    kind: 'video-assets', label: '视频资产库', category: '资产节点', accent: '#38bdf8', tone: 'asset', outputType: 'video', inputTypes: [], metricKey: 'sourceVideos',
    description: '直接调用标准工作台中已经生成、上传或导入的视频。', config: { assetId: '' }
  },
  {
    kind: 'video-tags', label: '视频打标', category: '管理节点', accent: '#fb923c', tone: 'manage', outputType: 'video', inputTypes: ['video'], metricKey: 'sourceVideos',
    description: '填写动作、情绪、强度、用途和循环状态。',
    config: { name: '数字人动作素材', actionName: '中性待机眨眼循环', actionCategory: 'face', emotion: '中性', stateTag: '中性待机', emotionColor: '#38bdf8', intensity: 'low', usageTags: '数字人驱动, MetaHuman', loopable: true, notes: '由节点工作流自动打标。' }
  },
  {
    kind: 'face-blend', label: '面部融合方式', category: '人物参数', accent: '#facc15', tone: 'parameter', outputType: 'blend', inputTypes: [],
    description: '选择仅面部锁定头颈，或保留面部与头颈运动。', config: { faceMotionMode: 'face_only' }
  },
  {
    kind: 'ue-conversion', label: 'UE 5.8 骨骼转换', category: '转换节点', accent: '#f97316', tone: 'convert', outputType: 'motion', inputTypes: ['video', 'blend'], metricKey: 'conversions',
    description: '把视频转换为 MetaHuman 面部、身体或完整动作。',
    config: { mode: 'face', bodyHeight: 170, enableFootLocking: true, actionName: '中性待机眨眼循环', actionEnglishName: 'Neutral Idle Blink Loop', actionDescription: '稳定的中性待机眨眼动作。' }
  },
  {
    kind: 'motion-output', label: '动作资产输出', category: '输出节点', accent: '#22c55e', tone: 'output', outputType: 'motion', inputTypes: ['motion'], metricKey: 'motionAssets',
    description: '预览并下载生成的 FBX 骨骼动作资产。', config: { autoOpen: false }
  },
  {
    kind: 'motion-assets', label: '动作资产库', category: '资产节点', accent: '#38bdf8', tone: 'asset', outputType: 'motion', inputTypes: [], metricKey: 'motionAssets',
    description: '直接调用标准工作台中已经转换完成的面部或身体骨骼资产。', config: { assetId: '' }
  }
];

export function createWorkflowNode(kind: WorkflowKind, id: string, position: { x: number; y: number }): WorkflowNode {
  const template = nodeTemplates.find((item) => item.kind === kind) ?? nodeTemplates[0];
  return {
    id,
    type: 'workflow',
    position,
    data: {
      ...template,
      config: { ...template.config },
      runState: 'idle',
      progress: 0
    }
  };
}

export function createMainWorkflow(): WorkflowSnapshot {
  const nodes = [
    createWorkflowNode('person-tags', 'person-tags', { x: 0, y: 0 }),
    createWorkflowNode('image-generator', 'image-generator', { x: 330, y: 0 }),
    createWorkflowNode('image-crop', 'image-crop', { x: 660, y: 0 }),
    createWorkflowNode('video-prompt', 'video-prompt', { x: 660, y: 260 }),
    createWorkflowNode('video-generator', 'video-generator', { x: 990, y: 70 }),
    createWorkflowNode('video-tags', 'video-tags', { x: 1320, y: 70 }),
    createWorkflowNode('face-blend', 'face-blend', { x: 1320, y: 340 }),
    createWorkflowNode('ue-conversion', 'ue-conversion', { x: 1650, y: 120 }),
    createWorkflowNode('motion-output', 'motion-output', { x: 1980, y: 120 })
  ];
  const pairs: Array<[string, string, WorkflowDataType, WorkflowDataType]> = [
    ['person-tags', 'image-generator', 'config', 'config'],
    ['image-generator', 'image-crop', 'image', 'image'],
    ['image-crop', 'video-generator', 'image', 'image'],
    ['video-prompt', 'video-generator', 'prompt', 'prompt'],
    ['video-generator', 'video-tags', 'video', 'video'],
    ['video-tags', 'ue-conversion', 'video', 'video'],
    ['face-blend', 'ue-conversion', 'blend', 'blend'],
    ['ue-conversion', 'motion-output', 'motion', 'motion']
  ];
  const edges: Edge[] = pairs.map(([source, target, sourceType, targetType], index) => ({
    id: `edge-${index}-${source}-${target}`,
    source,
    target,
    sourceHandle: `out-${sourceType}`,
    targetHandle: `in-${targetType}`,
    type: 'smoothstep',
    animated: false,
    style: { stroke: '#4b6478', strokeWidth: 2 }
  }));
  return { nodes, edges };
}
