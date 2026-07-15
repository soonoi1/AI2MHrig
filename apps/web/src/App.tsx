import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import type {
  ConversionCapabilitiesResponse,
  ConversionJob,
  ConversionMode,
  FaceMotionMode,
  CreateConversionRequest,
  CreateJobRequest,
  GenerateReferenceImagesRequest,
  JobRecord,
  MotionAsset,
  MotionAssetType,
  MotionIntensity,
  ManagedPromptPreset,
  OutputMode,
  PromptAgentGenerateResponse,
  PromptAgentStatus,
  ProviderSettings,
  ReferenceImageAsset,
  ReferenceImageMetadataInput,
  ReferenceImageShotType,
  ReferenceImageSourceType,
  ReferenceImageStatus,
  SourceVideoAsset,
  SourceVideoMetadataInput,
  SourceVideoSourceType,
  SourceVideoStatus,
  VideoProviderId
} from '@ai2mhrig/shared';

import {
  createConversion,
  createJob,
  deleteReferenceImage,
  downloadMotionAssets,
  generateManagedPromptPresets,
  getConversionCapabilities,
  getConversionJob,
  getHealth,
  getJob,
  getProviderSettings,
  generateReferenceImages,
  importReferenceImage,
  importSourceVideo,
  listConversionJobs,
  listJobs,
  listMotionAssets,
  listManagedPromptPresets,
  listReferenceImages,
  listSourceVideos,
  openReferenceImageFolder,
  openConversionOutput,
  openMotionAssetFolder,
  openSourceVideoFolder,
  getPromptAgentStatus,
  retryConversion,
  saveProviderSettings,
  updateReferenceImage,
  updateSourceVideo,
  uploadMotionAsset,
  uploadReferenceImage,
  uploadSourceVideo
} from './api';
import { videoPromptCategories, videoPromptPresets, type VideoPromptPreset } from './promptPresets';
import './styles.css';

const WorkflowCanvas = lazy(() => import('./WorkflowCanvas').then((module) => ({ default: module.WorkflowCanvas })));

type PageKey =
  | 'dashboard'
  | 'referenceImages'
  | 'stage1'
  | 'sourceVideos'
  | 'conversionQueue'
  | 'motionAssets'
  | 'motionRules'
  | 'settings';

interface NavItem {
  key: PageKey;
  label: string;
  description: string;
}

type MetadataFormState = {
  name: string;
  characterId: string;
  characterName: string;
  stateTag: string;
  actionName: string;
  actionCategory: string;
  tags: string;
  emotion: string;
  emotionColor: string;
  intensity: MotionIntensity;
  usageTags: string;
  loopable: boolean;
  notes: string;
};

type ReferenceImageFormState = {
  name: string;
  characterId: string;
  characterName: string;
  shotType: ReferenceImageShotType;
  ageGroup: string;
  gender: string;
  ethnicity: string;
  skinTone: string;
  hairStyle: string;
  hairColor: string;
  faceShape: string;
  bodyType: string;
  style: string;
  camera: string;
  lighting: string;
  clothing: string;
  background: string;
  tags: string;
  usageTags: string;
  status: ReferenceImageStatus;
  notes: string;
};

type ReferenceGenerateState = ReferenceImageFormState & {
  prompt: string;
  negativePrompt: string;
  modelName: string;
  ratio: string;
  quality: string;
  resolution: string;
  count: number;
};

type SourceFilterKey = 'all' | 'face' | 'body' | 'face_body' | 'idle' | 'gesture' | 'uncategorized';
type ReferenceFilterKey = 'all' | ReferenceImageShotType | 'ready' | 'generated' | 'manual';
type ResolutionOption = '480p' | '720p' | '1080p' | '4k';

type VideoModelOption = {
  value: string;
  label: string;
  vendor: string;
  vip?: boolean;
  modeType: string;
  ratios?: string[];
  resolutions: ResolutionOption[];
  defaultResolution: ResolutionOption;
  duration: {
    min: number;
    max: number;
    default: number;
  };
  costByResolution: Partial<Record<ResolutionOption, string>>;
  state: string;
  note: string;
};

type ImageModelOption = {
  value: string;
  label: string;
  vendor: string;
  qualities: string[];
  resolutions: string[];
  ratios: string[];
  counts: number[];
  defaultQuality: string;
  defaultResolution: string;
  defaultRatio: string;
  defaultCount: number;
  state: string;
  costHint: string;
  note: string;
};

type ReferenceGenerationQueueItem = {
  id: string;
  title: string;
  modelName: string;
  ratio: string;
  count: number;
  costHint: string;
  status: 'queued' | 'running' | 'completed' | 'failed';
  message: string;
  createdAt: string;
};

const navItems: NavItem[] = [
  { key: 'dashboard', label: '总览', description: '项目运行概况' },
  { key: 'referenceImages', label: '人物镜头图库', description: '生成人物参考图片' },
  { key: 'stage1', label: '第一阶段视频驱动', description: '生成视频 / 上传视频' },
  { key: 'sourceVideos', label: '源视频素材库', description: '待转换的视频原料' },
  { key: 'conversionQueue', label: '转换队列', description: '虚幻引擎批量转换任务' },
  { key: 'motionAssets', label: '动作资产库', description: '已转换的数字人动作' },
  { key: 'motionRules', label: '动作规则库', description: '智能挑选动作的规则' },
  { key: 'settings', label: '设置', description: '平台 / 引擎 / 存储配置' }
];

const statusLabels: Record<JobRecord['status'], string> = {
  pending: '排队中',
  generating_video: '生成视频中',
  video_ready: '视频已生成',
  converting_ue: '虚幻引擎转换中',
  completed: '已完成',
  failed: '失败'
};

const outputModeLabels: Record<OutputMode, string> = {
  face: '面部驱动',
  body: '全身动作',
  face_and_body: '面部 + 全身'
};

const sourceTypeLabels: Record<SourceVideoAsset['sourceType'], string> = {
  upload: '拖拽上传',
  ai_generated: '生成入库',
  linked_file: '本地导入'
};

const sourceStatusLabels: Record<SourceVideoStatus, string> = {
  draft: '草稿',
  ready: '可转换',
  generated: '生成完成',
  uploaded: '上传完成',
  converted: '已转换',
  failed: '失败',
  rejected: '弃用'
};

const conversionStatusLabels: Record<ConversionJob['status'], string> = {
  queued: '排队中',
  preparing: '准备素材中',
  running_ue: 'UE 5.8 转换中',
  completed: '转换完成',
  failed: '转换失败'
};

const conversionModeLabels: Record<ConversionMode, string> = {
  face: '面部动作',
  body: '身体动作',
  face_and_body: '面部 + 身体'
};

const faceMotionModeOptions: Array<{ value: FaceMotionMode; label: string; description: string }> = [
  {
    value: 'face_only',
    label: '仅面部，锁定头颈',
    description: '只保留表情、眼睛和嘴部变化，不导出视频中的转头与脖子扭动，适合叠加到已有身体动画。'
  },
  {
    value: 'face_with_neck',
    label: '面部 + 头颈运动',
    description: '保留表情以及视频中的抬头、低头和转头，适合完整复现原视频表演。'
  }
];

function getFaceMotionModeLabel(mode?: FaceMotionMode) {
  return faceMotionModeOptions.find((option) => option.value === (mode ?? 'face_with_neck'))?.label ?? '面部 + 头颈运动';
}

function defaultEnglishActionName(name: string) {
  const rules: Array<[RegExp, string]> = [
    [/蹲起/, 'Squat and Stand'],
    [/眨眼/, 'Blink'],
    [/点头/, 'Nod'],
    [/挥手/, 'Wave'],
    [/讲解|手势/, 'Presentation Gesture'],
    [/待机/, 'Idle']
  ];
  return rules.find(([pattern]) => pattern.test(name))?.[1] ?? 'Converted Motion';
}

const motionAssetTypeLabels: Record<MotionAssetType, string> = {
  face: '面部动作',
  body: '身体动作',
  face_and_body: '面部 + 身体',
  unknown: '未分类'
};

const motionAssetSourceLabels: Record<MotionAsset['source'], string> = {
  conversion: '转换任务生成',
  manual_upload: '手动导入'
};

const referenceSourceTypeLabels: Record<ReferenceImageSourceType, string> = {
  libtv_generated: 'LibTV 生成',
  upload: '手动上传',
  linked_file: '本地导入'
};

const referenceShotTypeLabels: Record<ReferenceImageShotType, string> = {
  face: '面部特写',
  portrait: '头像',
  half_body: '半身像',
  full_body: '全身像'
};

const referenceStatusLabels: Record<ReferenceImageStatus, string> = {
  draft: '草稿',
  ready: '可用于视频',
  used_for_video: '已用于视频',
  rejected: '弃用'
};

const referenceQueueStatusLabels: Record<ReferenceGenerationQueueItem['status'], string> = {
  queued: '排队中',
  running: '生成中',
  completed: '已完成',
  failed: '失败'
};

const intensityLabels: Record<MotionIntensity, string> = {
  low: '低',
  medium: '中',
  high: '高'
};

const providerLabels: Record<VideoProviderId, string> = {
  mock: '测试模式',
  jimeng: '即梦',
  libtv: 'LibTV'
};

const actionCategoryOptions = [
  { value: 'face', label: '面部表情' },
  { value: 'body', label: '身体动作' },
  { value: 'face_body', label: '面部 + 身体' },
  { value: 'gesture', label: '手势动作' },
  { value: 'idle', label: '待机循环' },
  { value: 'speech', label: '说话辅助' }
];

const actionPresetOptions = [
  '中性待机眨眼循环',
  '轻微点头确认',
  '自然微笑出现',
  '讲解时轻微手势',
  '全身站姿待机循环',
  '安静倾听状态'
];

const emotionOptions = [
  { label: '中性', color: '#7dd3fc' },
  { label: '开心', color: '#facc15' },
  { label: '思考', color: '#a78bfa' },
  { label: '严肃', color: '#94a3b8' },
  { label: '惊讶', color: '#fb923c' },
  { label: '生气', color: '#f87171' },
  { label: '疑惑', color: '#c084fc' },
  { label: '放松', color: '#86efac' }
];
const tagSuggestions = ['待机', '眨眼', '点头', '微笑', '挥手', '讲解', '强调', '循环', '正脸', '全身', '固定镜头'];
const usageSuggestions = ['数字人', '状态融合', '面部驱动', '对话中', '开场', '结束', '等待', '讲解'];

const sourceFilterOptions: Array<{ key: SourceFilterKey; label: string }> = [
  { key: 'all', label: '全部' },
  { key: 'face', label: '面部' },
  { key: 'body', label: '身体' },
  { key: 'face_body', label: '面部 + 身体' },
  { key: 'idle', label: '待机循环' },
  { key: 'gesture', label: '手势' },
  { key: 'uncategorized', label: '未分类' }
];

const referenceFilterOptions: Array<{ key: ReferenceFilterKey; label: string }> = [
  { key: 'all', label: '全部' },
  { key: 'face', label: '面部特写' },
  { key: 'portrait', label: '头像' },
  { key: 'half_body', label: '半身像' },
  { key: 'full_body', label: '全身像' },
  { key: 'ready', label: '可用于视频' },
  { key: 'generated', label: '平台生成' },
  { key: 'manual', label: '手动入库' }
];

const ageGroupOptions = ['10岁', '15岁', '20岁', '25岁', '30岁', '35岁', '40岁', '50岁', '60岁', '70岁'];
const genderOptions = ['女性', '男性', '中性气质'];
const ethnicityOptions = ['东亚', '东南亚', '南亚', '白人', '黑人', '拉丁裔', '中东', '混血'];
const skinToneOptions = ['冷白皮', '自然浅肤', '自然中肤', '小麦肤', '深棕肤', '深黑肤', '雀斑自然肤'];
const hairStyleOptions = ['短直发', '齐肩发', '中长直发', '长直发', '自然卷发', '波浪卷发', '马尾', '盘发', '寸头', '光头', '齐刘海'];
const hairColorOptions = ['黑色', '深棕色', '浅棕色', '金色', '红棕色', '灰白色', '银白色'];
const faceShapeOptions = ['圆脸', '鹅蛋脸', '方脸', '长脸', '心形脸', '高颧骨'];
const bodyTypeOptions = ['纤细', '标准', '运动型', '丰满', '高挑', '矮小', '宽肩'];
const referenceStyleOptions = ['写实棚拍', '证件照参考', '电影写实', '自然生活照', '虚幻数字人参考', '游戏角色参考', '时尚杂志棚拍'];
const cameraOptions = ['正脸固定镜头', '三分之二侧脸', '正面胸像', '正面半身', '全身正面站姿', 'A 型自然站姿', 'T 型参考站姿'];
const lightingOptions = ['柔和棚灯', '均匀证件照光', '自然窗光', '阴天柔光', '三点布光', '低对比柔光'];
const clothingOptions = ['纯色上衣', '白衬衫', '黑色高领', '运动服', '商务外套', '简单连衣裙', '朴素儿童上衣'];
const backgroundOptions = ['纯灰背景', '纯白背景', '浅蓝背景', '摄影棚背景', '简洁室内背景', '虚幻数字人参考背景'];
const referenceTagSuggestions = ['视频驱动参考图', '面部清晰', '五官稳定', '全身完整', '手脚可见', '固定镜头', '干净背景', '状态融合'];

const imageModelOptions: ImageModelOption[] = [
  {
    value: 'Lib Navo Pro',
    label: 'Lib Navo Pro（高质量）',
    vendor: 'LibTV',
    qualities: ['1K', '2K', '4K'],
    resolutions: ['由质量决定'],
    ratios: ['1:1', '2:3', '3:4', '4:3', '3:2', '4:5', '5:4', '9:16', '16:9', '21:9'],
    counts: [1, 2, 4],
    defaultQuality: '2K',
    defaultResolution: '由质量决定',
    defaultRatio: '1:1',
    defaultCount: 1,
    state: '高质量全能图片模型',
    costHint: '中高消耗，正式出图时使用',
    note: '你提到的 nano pro 在 LibTV 当前模型列表中的实际名称是 Lib Navo Pro，人物一致性和图片编辑能力较强。'
  },
  {
    value: 'Lib Navo 2',
    label: 'Lib Navo 2（快速）',
    vendor: 'LibTV',
    qualities: ['1K', '2K', '4K'],
    resolutions: ['由质量决定'],
    ratios: ['1:1', '2:3', '3:4', '4:3', '3:2', '4:5', '5:4', '9:16', '16:9', '21:9'],
    counts: [1, 2, 4],
    defaultQuality: '2K',
    defaultResolution: '由质量决定',
    defaultRatio: '1:1',
    defaultCount: 1,
    state: '快速全能图片模型',
    costHint: '中等消耗，适合快速试图',
    note: '支持联网搜索，出图速度比高质量版更快。'
  },
  {
    value: 'Lib Image',
    label: 'Lib Image',
    vendor: 'LibTV',
    qualities: ['low', 'medium', 'high'],
    resolutions: ['1K', '2K', '4K'],
    ratios: ['1:1', '2:3', '3:4', '4:3', '3:2', '9:16', '16:9'],
    counts: [1, 2, 4],
    defaultQuality: 'medium',
    defaultResolution: '2K',
    defaultRatio: '1:1',
    defaultCount: 1,
    state: '默认低消耗图片模型',
    costHint: '低到中等消耗，适合批量试人物设定',
    note: '支持质量、清晰度、比例和 1/2/4 张输出，适合作为首批样张模型。'
  },
  {
    value: 'Seedream 5.0 Lite',
    label: 'Seedream 5.0 Lite',
    vendor: 'LibTV',
    qualities: ['2K', '4K'],
    resolutions: ['由质量决定'],
    ratios: ['1:1', '2:3', '3:4', '4:3', '3:2', '9:16', '16:9'],
    counts: [1, 2, 4],
    defaultQuality: '2K',
    defaultResolution: '由质量决定',
    defaultRatio: '1:1',
    defaultCount: 1,
    state: '出图速度快，适合中文人物设定',
    costHint: '中等消耗，2K 比 4K 更省',
    note: '该模型的清晰度由“质量”里的 2K / 4K 控制。'
  },
  {
    value: 'Seedream 5.0 Pro',
    label: 'Seedream 5.0 Pro',
    vendor: 'LibTV',
    qualities: ['2K', '4K'],
    resolutions: ['由质量决定'],
    ratios: ['1:1', '2:3', '3:4', '4:3', '3:2', '9:16', '16:9'],
    counts: [1, 2, 4],
    defaultQuality: '2K',
    defaultResolution: '由质量决定',
    defaultRatio: '1:1',
    defaultCount: 1,
    state: '高质量图片模型',
    costHint: '中高消耗，建议正式筛选时使用',
    note: '适合更精细的人脸一致性测试，批量试错先用 2K。'
  },
  {
    value: 'Seedream 4.6',
    label: 'Seedream 4.6',
    vendor: 'LibTV',
    qualities: ['2K', '4K'],
    resolutions: ['由质量决定'],
    ratios: ['1:1', '2:3', '3:4', '4:3', '3:2', '9:16', '16:9'],
    counts: [1, 2, 4],
    defaultQuality: '2K',
    defaultResolution: '由质量决定',
    defaultRatio: '1:1',
    defaultCount: 1,
    state: '人像一致性较稳',
    costHint: '中等消耗',
    note: '适合生成不同年龄、肤色、发型的人像参考。'
  },
  {
    value: 'Qwen Image',
    label: 'Qwen Image',
    vendor: 'LibTV',
    qualities: ['默认'],
    resolutions: ['默认'],
    ratios: ['1:1', '2:3', '3:4', '4:3', '3:2', '9:16', '16:9'],
    counts: [1],
    defaultQuality: '默认',
    defaultResolution: '默认',
    defaultRatio: '1:1',
    defaultCount: 1,
    state: '文字理解强',
    costHint: '按平台实际扣除',
    note: '主要用于对中文提示词理解做对比，参数会按 LibTV schema 自动裁剪。'
  },
  ...[
    ['悠船 V8.1', '悠船 V8.1（写实审美）', '电影感和画面细节较强'],
    ['悠船 V7', '悠船 V7（电影质感）', '适合创意人物与电影质感画面'],
    ['悠船 Niji 7', '悠船 Niji 7（动漫风格）', '适合动漫和风格化人物，不建议用于写实骨骼参考'],
    ['Seedream 4.5', 'Seedream 4.5', '多人物一致性较好，适合中文人物提示词'],
    ['Z-image Turbo', 'Z-image Turbo（极速写实）', '生成速度快，适合低成本筛选写实人物'],
    ['Lib Navo', 'Lib Navo（基础版）', '语义理解较强，适合基础图片生成与编辑'],
    ['Qwen Edit', 'Qwen Edit（图片编辑）', '主要用于修改已有图片，纯文字生图能力以平台实际结果为准'],
    ['Seedream 4.0', 'Seedream 4.0', '生成速度快，适合基础人物样张']
  ].map(([value, label, note]) => ({
    value,
    label,
    vendor: 'LibTV',
    qualities: ['默认'],
    resolutions: ['默认'],
    ratios: ['1:1', '2:3', '3:4', '4:3', '3:2', '9:16', '16:9'],
    counts: [1],
    defaultQuality: '默认',
    defaultResolution: '默认',
    defaultRatio: '1:1',
    defaultCount: 1,
    state: 'LibTV 当前可用模型',
    costHint: '按 LibTV 平台实际扣除',
    note
  }))
];

const starterReferencePresets: Array<Pick<ReferenceGenerateState, 'name' | 'shotType' | 'ageGroup' | 'gender' | 'ethnicity' | 'skinTone' | 'hairStyle' | 'hairColor' | 'faceShape' | 'bodyType' | 'style' | 'camera' | 'lighting' | 'clothing' | 'background' | 'tags' | 'usageTags'>> = [
  { name: '东亚女性 10岁 面部', shotType: 'face', ageGroup: '10岁', gender: '女性', ethnicity: '东亚', skinTone: '自然浅肤', hairStyle: '齐肩发', hairColor: '黑色', faceShape: '圆脸', bodyType: '标准', style: '证件照参考', camera: '正脸固定镜头', lighting: '均匀证件照光', clothing: '朴素儿童上衣', background: '纯灰背景', tags: '面部清晰, 儿童, 东亚', usageTags: '视频驱动参考图' },
  { name: '东亚女性 15岁 面部', shotType: 'face', ageGroup: '15岁', gender: '女性', ethnicity: '东亚', skinTone: '自然浅肤', hairStyle: '中长直发', hairColor: '黑色', faceShape: '鹅蛋脸', bodyType: '标准', style: '证件照参考', camera: '正脸固定镜头', lighting: '均匀证件照光', clothing: '朴素儿童上衣', background: '纯灰背景', tags: '面部清晰, 青少年, 东亚', usageTags: '视频驱动参考图' },
  { name: '东亚女性 20岁 半身', shotType: 'half_body', ageGroup: '20岁', gender: '女性', ethnicity: '东亚', skinTone: '自然浅肤', hairStyle: '长直发', hairColor: '黑色', faceShape: '鹅蛋脸', bodyType: '纤细', style: '写实棚拍', camera: '正面半身', lighting: '柔和棚灯', clothing: '纯色上衣', background: '纯灰背景', tags: '半身, 面部清晰, 东亚', usageTags: '视频驱动参考图, 状态融合' },
  { name: '东亚女性 25岁 全身', shotType: 'full_body', ageGroup: '25岁', gender: '女性', ethnicity: '东亚', skinTone: '自然浅肤', hairStyle: '中长直发', hairColor: '黑色', faceShape: '鹅蛋脸', bodyType: '标准', style: '虚幻数字人参考', camera: '全身正面站姿', lighting: '柔和棚灯', clothing: '纯色上衣', background: '纯灰背景', tags: '全身完整, 手脚可见, 东亚', usageTags: '视频驱动参考图, 全身动作' },
  { name: '白人男性 30岁 面部', shotType: 'face', ageGroup: '30岁', gender: '男性', ethnicity: '白人', skinTone: '自然浅肤', hairStyle: '短直发', hairColor: '深棕色', faceShape: '方脸', bodyType: '标准', style: '写实棚拍', camera: '正脸固定镜头', lighting: '柔和棚灯', clothing: '白衬衫', background: '纯灰背景', tags: '面部清晰, 白人, 男性', usageTags: '视频驱动参考图' },
  { name: '黑人女性 30岁 半身', shotType: 'half_body', ageGroup: '30岁', gender: '女性', ethnicity: '黑人', skinTone: '深棕肤', hairStyle: '自然卷发', hairColor: '黑色', faceShape: '高颧骨', bodyType: '标准', style: '写实棚拍', camera: '正面半身', lighting: '三点布光', clothing: '纯色上衣', background: '浅蓝背景', tags: '半身, 面部清晰, 黑人', usageTags: '视频驱动参考图, 状态融合' },
  { name: '拉丁裔男性 40岁 全身', shotType: 'full_body', ageGroup: '40岁', gender: '男性', ethnicity: '拉丁裔', skinTone: '小麦肤', hairStyle: '短直发', hairColor: '深棕色', faceShape: '长脸', bodyType: '运动型', style: '虚幻数字人参考', camera: '全身正面站姿', lighting: '柔和棚灯', clothing: '商务外套', background: '纯灰背景', tags: '全身完整, 拉丁裔, 男性', usageTags: '视频驱动参考图, 全身动作' },
  { name: '混血女性 60岁 面部', shotType: 'face', ageGroup: '60岁', gender: '女性', ethnicity: '混血', skinTone: '自然中肤', hairStyle: '齐肩发', hairColor: '灰白色', faceShape: '鹅蛋脸', bodyType: '标准', style: '证件照参考', camera: '正脸固定镜头', lighting: '均匀证件照光', clothing: '黑色高领', background: '纯灰背景', tags: '面部清晰, 中老年, 混血', usageTags: '视频驱动参考图' }
];

const jimengModelOptions: VideoModelOption[] = [
  {
    value: 'seedance2.0mini',
    label: 'Seedance 2.0 Mini',
    vendor: '即梦',
    modeType: 'image2video',
    resolutions: ['720p'],
    defaultResolution: '720p',
    duration: { min: 4, max: 15, default: 4 },
    costByResolution: { '720p': '预估 36 点 / 4 秒' },
    state: '低消耗，适合快速试素材',
    note: '即梦 CLI 限制：该模型只支持 720p。'
  },
  {
    value: 'seedance2.0fast',
    label: 'Seedance 2.0 Fast',
    vendor: '即梦',
    modeType: 'image2video',
    resolutions: ['720p'],
    defaultResolution: '720p',
    duration: { min: 4, max: 15, default: 4 },
    costByResolution: { '720p': '预估 60 点 / 4 秒' },
    state: '速度优先，质量比 Mini 稳',
    note: '即梦 CLI 限制：该模型只支持 720p。'
  },
  {
    value: 'seedance2.0',
    label: 'Seedance 2.0',
    vendor: '即梦',
    modeType: 'image2video',
    resolutions: ['720p'],
    defaultResolution: '720p',
    duration: { min: 4, max: 15, default: 4 },
    costByResolution: { '720p': '预估 90 点 / 4 秒' },
    state: '质量优先，适合正式素材',
    note: '即梦 CLI 限制：非 VIP 2.0 只支持 720p。'
  },
  {
    value: 'seedance2.0fast_vip',
    label: 'Seedance 2.0 Fast VIP',
    vendor: '即梦',
    vip: true,
    modeType: 'image2video',
    resolutions: ['720p'],
    defaultResolution: '720p',
    duration: { min: 4, max: 15, default: 4 },
    costByResolution: { '720p': '预估 90 点 / 4 秒' },
    state: 'VIP 快速通道',
    note: '即梦 CLI 当前说明：该模型仍只支持 720p。'
  },
  {
    value: 'seedance2.0_vip',
    label: 'Seedance 2.0 VIP',
    vendor: '即梦',
    vip: true,
    modeType: 'image2video',
    resolutions: ['720p', '1080p', '4k'],
    defaultResolution: '1080p',
    duration: { min: 4, max: 15, default: 4 },
    costByResolution: { '720p': '预估 120 点 / 4 秒', '1080p': '预估 180 点 / 4 秒', '4k': '预估 320 点 / 4 秒' },
    state: 'VIP 高质量模型，支持 1080p / 4K',
    note: '即梦 CLI 明确写明：只有 seedance2.0_vip 支持 720p、1080p、4k。'
  },
  {
    value: 'seedance1.5pro',
    label: 'Seedance 1.5 Pro',
    vendor: '即梦',
    modeType: 'image2video',
    resolutions: ['720p'],
    defaultResolution: '720p',
    duration: { min: 4, max: 12, default: 4 },
    costByResolution: { '720p': '预估 75 点 / 4 秒' },
    state: '老一代高质量模型',
    note: '支持 4-12 秒，清晰度只支持 720p。'
  },
  {
    value: 'seedance1.0fast',
    label: 'Seedance 1.0 Fast',
    vendor: '即梦',
    modeType: 'image2video',
    resolutions: ['720p'],
    defaultResolution: '720p',
    duration: { min: 3, max: 10, default: 4 },
    costByResolution: { '720p': '预估 40 点 / 4 秒' },
    state: '低到中等消耗',
    note: '适合便宜试错，只支持 720p。'
  },
  {
    value: 'seedance1.0',
    label: 'Seedance 1.0',
    vendor: '即梦',
    modeType: 'image2video',
    resolutions: ['720p'],
    defaultResolution: '720p',
    duration: { min: 3, max: 10, default: 4 },
    costByResolution: { '720p': '预估 55 点 / 4 秒' },
    state: '旧模型稳定档',
    note: '适合兼容性测试，只支持 720p。'
  }
];

const libtvModelOptions: VideoModelOption[] = [
  {
    value: 'Seedance 2.0 Mini',
    label: 'Seedance 2.0 Mini',
    vendor: 'LibTV',
    vip: true,
    modeType: 'singleImage2video',
    resolutions: ['480p', '720p'],
    defaultResolution: '480p',
    duration: { min: 4, max: 15, default: 4 },
    costByResolution: { '480p': '预估低消耗', '720p': '预估中低消耗' },
    state: '已验证，可生成 4 秒面部素材',
    note: '来自 LibTV 模型 schema：支持 480p / 720p。'
  },
  {
    value: 'Seedance 2.0 Fast VIP',
    label: 'Seedance 2.0 Fast VIP',
    vendor: 'LibTV',
    vip: true,
    modeType: 'singleImage2video',
    resolutions: ['480p', '720p', '1080p', '4k'],
    defaultResolution: '720p',
    duration: { min: 4, max: 15, default: 4 },
    costByResolution: { '480p': '预估中等消耗', '720p': '预估中高消耗', '1080p': '预估高消耗', '4k': '预估很高消耗' },
    state: '会员快速通道，质量更高',
    note: 'Seedance 2.0 Fast VIP 属于 2.0 VIP 系列，支持更高清晰度。'
  },
  {
    value: 'Seedance 2.0 VIP',
    label: 'Seedance 2.0 VIP',
    vendor: 'LibTV',
    vip: true,
    modeType: 'singleImage2video',
    resolutions: ['480p', '720p', '1080p', '4k'],
    defaultResolution: '1080p',
    duration: { min: 4, max: 15, default: 4 },
    costByResolution: { '480p': '预估中等消耗', '720p': '预估中高消耗', '1080p': '预估高消耗', '4k': '预估很高消耗' },
    state: 'LibTV 最强 Seedance 2.0 档位',
    note: '来自 LibTV schema：支持 480p / 720p / 1080p / 4K。'
  },
  {
    value: 'Happy Horse 1.1',
    label: 'Happy Horse 1.1',
    vendor: 'LibTV',
    vip: true,
    modeType: 'singleImage2video',
    resolutions: ['720p'],
    defaultResolution: '720p',
    duration: { min: 4, max: 15, default: 4 },
    costByResolution: { '720p': '预估中高消耗' },
    state: '阿里视频模型，一致性与视听质量更可控',
    note: '适合后续测试动作幅度更大的素材。'
  },
  {
    value: 'Happy Horse 1.0',
    label: 'Happy Horse 1.0',
    vendor: 'LibTV',
    vip: true,
    modeType: 'singleImage2video',
    resolutions: ['720p'],
    defaultResolution: '720p',
    duration: { min: 4, max: 15, default: 4 },
    costByResolution: { '720p': '预估中等消耗' },
    state: '阿里视频模型，支持多参数生成',
    note: '备选测试模型。'
  },
  {
    value: 'Kling O3',
    label: 'Kling O3',
    vendor: 'LibTV',
    vip: true,
    modeType: 'singleImage2video',
    resolutions: ['720p'],
    defaultResolution: '720p',
    duration: { min: 4, max: 10, default: 5 },
    costByResolution: { '720p': '预估高消耗' },
    state: '可灵编辑/参考一致性模型',
    note: '更适合参考一致性与多镜头，不一定适合最省积分。'
  },
  {
    value: 'Kling 3.0 Turbo',
    label: 'Kling 3.0 Turbo',
    vendor: 'LibTV',
    vip: true,
    modeType: 'singleImage2video',
    resolutions: ['720p'],
    defaultResolution: '720p',
    duration: { min: 4, max: 10, default: 5 },
    costByResolution: { '720p': '预估高消耗' },
    state: '高质感视频生成模型',
    note: '适合正式质量测试。'
  },
  {
    value: 'Kling 3.0',
    label: 'Kling 3.0',
    vendor: 'LibTV',
    vip: true,
    modeType: 'singleImage2video',
    resolutions: ['720p'],
    defaultResolution: '720p',
    duration: { min: 4, max: 10, default: 5 },
    costByResolution: { '720p': '预估高消耗' },
    state: '高质感视频生成模型',
    note: '适合正式质量测试。'
  },
  {
    value: 'Wan 2.7',
    label: 'Wan 2.7',
    vendor: 'LibTV',
    modeType: 'singleImage2video',
    resolutions: ['720p'],
    defaultResolution: '720p',
    duration: { min: 4, max: 15, default: 5 },
    costByResolution: { '720p': '预估中等消耗' },
    state: '全能参考模型',
    note: '适合泛化参考测试。'
  },
  {
    value: 'Wan 2.6',
    label: 'Wan 2.6',
    vendor: 'LibTV',
    modeType: 'singleImage2video',
    resolutions: ['720p'],
    defaultResolution: '720p',
    duration: { min: 4, max: 15, default: 5 },
    costByResolution: { '720p': '预估中等消耗' },
    state: '音画同步，支持多机位镜头',
    note: '备选视频模型。'
  },
  {
    value: 'Hailuo 2.3 Fast',
    label: 'Hailuo 2.3 Fast',
    vendor: 'LibTV',
    modeType: 'singleImage2video',
    resolutions: ['720p'],
    defaultResolution: '720p',
    duration: { min: 4, max: 10, default: 5 },
    costByResolution: { '720p': '预估中低消耗' },
    state: '动作、表情、镜头表达较快',
    note: '可作为省时间的备选。'
  },
  {
    value: 'Hailuo 2.3',
    label: 'Hailuo 2.3',
    vendor: 'LibTV',
    modeType: 'singleImage2video',
    resolutions: ['720p'],
    defaultResolution: '720p',
    duration: { min: 4, max: 10, default: 5 },
    costByResolution: { '720p': '预估中等消耗' },
    state: '更高质感的海螺模型',
    note: '适合动作幅度测试。'
  },
  {
    value: 'Seedance1.5 Pro',
    label: 'Seedance 1.5 Pro',
    vendor: 'LibTV',
    modeType: 'singleImage2video',
    resolutions: ['720p'],
    defaultResolution: '720p',
    duration: { min: 4, max: 12, default: 4 },
    costByResolution: { '720p': '预估中高消耗' },
    state: '老一代高质量 Seedance',
    note: '支持最长 12 秒。'
  },
  {
    value: 'Seedance 1.0 Pro',
    label: 'Seedance 1.0 Pro',
    vendor: 'LibTV',
    vip: true,
    modeType: 'singleImage2video',
    resolutions: ['1080p'],
    defaultResolution: '1080p',
    duration: { min: 4, max: 10, default: 4 },
    costByResolution: { '1080p': '预估高消耗' },
    state: '高精度提示词理解，1080p',
    note: 'LibTV 模型描述标注 1080P。'
  },
  {
    value: 'Seedance 1.0 Lite',
    label: 'Seedance 1.0 Lite',
    vendor: 'LibTV',
    vip: true,
    modeType: 'singleImage2video',
    resolutions: ['720p'],
    defaultResolution: '720p',
    duration: { min: 4, max: 10, default: 4 },
    costByResolution: { '720p': '预估低消耗' },
    state: '轻量快速',
    note: '适合快速试错。'
  },
  {
    value: 'Kling 2.6',
    label: 'Kling 2.6',
    vendor: 'LibTV',
    vip: true,
    modeType: 'singleImage2video',
    resolutions: ['720p'],
    defaultResolution: '720p',
    duration: { min: 4, max: 10, default: 5 },
    costByResolution: { '720p': '预估中高消耗' },
    state: '可灵 2.6，直出音画同步',
    note: '适合动作质量对比。'
  },
  {
    value: 'Kling 2.5',
    label: 'Kling 2.5',
    vendor: 'LibTV',
    vip: true,
    modeType: 'singleImage2video',
    resolutions: ['720p'],
    defaultResolution: '720p',
    duration: { min: 4, max: 10, default: 5 },
    costByResolution: { '720p': '预估中等消耗' },
    state: '速度快、效果稳定、性价比高',
    note: '适合动作幅度稍大的素材。'
  },
  {
    value: 'Kling 2.1',
    label: 'Kling 2.1',
    vendor: 'LibTV',
    vip: true,
    modeType: 'singleImage2video',
    resolutions: ['720p'],
    defaultResolution: '720p',
    duration: { min: 4, max: 10, default: 5 },
    costByResolution: { '720p': '预估中等消耗' },
    state: '支持首尾帧，图生视频效果较稳',
    note: '适合首尾帧方向后续扩展。'
  },
  {
    value: 'OmniHuman 1.5',
    label: 'OmniHuman 1.5',
    vendor: 'LibTV',
    vip: true,
    modeType: 'singleImage2video',
    resolutions: ['720p'],
    defaultResolution: '720p',
    duration: { min: 4, max: 15, default: 5 },
    costByResolution: { '720p': '预估高消耗' },
    state: '多模态数字人视频生成',
    note: '和你的数字人方向相关，后续可专门验证。'
  },
  {
    value: 'Pixverse V5.5',
    label: 'Pixverse V5.5',
    vendor: 'LibTV',
    vip: true,
    modeType: 'singleImage2video',
    resolutions: ['720p'],
    defaultResolution: '720p',
    duration: { min: 4, max: 10, default: 5 },
    costByResolution: { '720p': '预估中等消耗' },
    state: '玩法丰富的视频模型',
    note: '作为风格化对比备选。'
  }
];

const mockModelOptions: VideoModelOption[] = [
  {
    value: 'local-test',
    label: '本地测试模型',
    vendor: '本地',
    modeType: 'test',
    resolutions: ['480p', '720p', '1080p'],
    defaultResolution: '480p',
    duration: { min: 4, max: 15, default: 4 },
    costByResolution: { '480p': '不消耗积分', '720p': '不消耗积分', '1080p': '不消耗积分' },
    state: '只验证流程，不调用外部平台',
    note: '适合测试 Web 流程。'
  }
];

const emotionLabels = emotionOptions.map((option) => option.label);

const commonTagLabels: Record<string, string> = {
  ai_generated: '生成入库',
  face: '面部',
  body: '身体',
  face_body: '面部 + 身体',
  face_and_body: '面部 + 身体',
  gesture: '手势',
  idle: '待机',
  blink: '眨眼',
  loop: '循环',
  neutral: '中性',
  happy: '开心',
  thinking: '思考',
  'digital-human': '数字人',
  'state-blend': '状态融合',
  'face-driving': '面部驱动',
  'seedance2.0mini': '低消耗模型',
  jimeng: '即梦',
  dreamina: '即梦',
  libtv: 'LibTV',
  mock: '测试模式'
};

const initialForm: CreateJobRequest = {
  provider: 'libtv',
  modelName: 'Seedance 2.0 Mini',
  aspectRatio: '16:9',
  estimatedCost: '预估低消耗',
  prompt:
    '生成一段 4 秒左右的数字人面部驱动视频。保持同一个人物身份，正脸近景，固定镜头，稳定光照，干净背景。动作只需要自然呼吸、轻微眨眼、很小的头部微动，表情保持中性平静，并在结尾回到接近开头的姿态。不要镜头移动，不要切镜头，不要缩放，不要张嘴说话，不要夸张表情。',
  negativePrompt:
    '镜头切换，镜头缩放，大幅转头，张嘴说话，夸张表情，运动模糊，身份漂移，帽子变形，背景变化，多人出现',
  character: '',
  action: '中性待机眨眼循环',
  expression: '中性平静',
  camera: '固定镜头，正脸视角',
  style: '写实，稳定光照，干净背景',
  duration: 4,
  resolution: '480p',
  seed: '',
  outputMode: 'face'
};

const initialMetadata: MetadataFormState = {
  name: '',
  characterId: '',
  characterName: '',
  stateTag: '',
  actionName: '',
  actionCategory: 'face',
  tags: '待机, 眨眼, 循环',
  emotion: '中性',
  emotionColor: '#7dd3fc',
  intensity: 'low',
  usageTags: '数字人, 状态融合, 面部驱动',
  loopable: true,
  notes: ''
};

const initialReferenceForm: ReferenceGenerateState = {
  name: '东亚女性 25岁 面部特写',
  characterId: '',
  characterName: '东亚女性 25岁',
  shotType: 'face',
  ageGroup: '25岁',
  gender: '女性',
  ethnicity: '东亚',
  skinTone: '自然浅肤',
  hairStyle: '中长直发',
  hairColor: '黑色',
  faceShape: '鹅蛋脸',
  bodyType: '标准',
  style: '写实棚拍',
  camera: '正脸固定镜头',
  lighting: '柔和棚灯',
  clothing: '纯色上衣',
  background: '纯灰背景',
  tags: '面部清晰, 五官稳定, 干净背景',
  usageTags: '视频驱动参考图, 状态融合',
  status: 'ready',
  notes: '',
  prompt: '',
  negativePrompt: '多人，文字水印，墨镜，帽子，遮挡脸部，夸张表情，复杂背景，畸形手指，低清晰度',
  modelName: 'Lib Image',
  ratio: '1:1',
  quality: 'medium',
  resolution: '2K',
  count: 1
};

function createInitialReferenceForm(settings?: ProviderSettings | null): ReferenceGenerateState {
  if (!settings) {
    return initialReferenceForm;
  }

  const model = getSelectedImageModel(settings.libtv.imageModelName);
  return {
    ...initialReferenceForm,
    modelName: settings.libtv.imageModelName || initialReferenceForm.modelName,
    quality: normalizeImageSetting(settings.libtv.imageQuality, model.qualities, model.defaultQuality),
    resolution: normalizeImageSetting(settings.libtv.imageResolution, model.resolutions, model.defaultResolution),
    ratio: normalizeImageSetting(settings.libtv.imageRatio, model.ratios, model.defaultRatio),
    count: normalizeImageCount(settings.libtv.imageCount, model.counts, model.defaultCount)
  };
}

function absoluteMediaUrl(url?: string) {
  if (!url) {
    return '';
  }
  return url.startsWith('http') ? url : url;
}

function metadataToInput(metadata: MetadataFormState): SourceVideoMetadataInput {
  return {
    name: metadata.name.trim() || undefined,
    characterId: metadata.characterId.trim() || undefined,
    characterName: metadata.characterName.trim() || undefined,
    stateTag: metadata.stateTag.trim() || undefined,
    actionName: metadata.actionName.trim() || undefined,
    actionCategory: metadata.actionCategory.trim() || undefined,
    tags: splitList(metadata.tags),
    emotion: metadata.emotion.trim() || undefined,
    emotionColor: metadata.emotionColor || undefined,
    intensity: metadata.intensity,
    usageTags: splitList(metadata.usageTags),
    loopable: metadata.loopable,
    notes: metadata.notes.trim() || undefined
  };
}

function assetToMetadata(asset: SourceVideoAsset): MetadataFormState {
  return {
    name: displayName(asset.name),
    characterId: asset.characterId ?? '',
    characterName: asset.characterName ?? '',
    stateTag: asset.stateTag ?? asset.emotion ?? '',
    actionName: displayName(asset.actionName),
    actionCategory: normalizeActionCategory(asset.actionCategory),
    tags: asset.tags.map(displayTag).join(', '),
    emotion: asset.emotion ? displayTag(asset.emotion) : '',
    emotionColor: asset.emotionColor ?? getEmotionColor(asset.emotion ? displayTag(asset.emotion) : '中性'),
    intensity: asset.intensity,
    usageTags: asset.usageTags.map(displayTag).join(', '),
    loopable: asset.loopable,
    notes: displayFreeText(asset.notes)
  };
}

function characterKey(asset: { characterId?: string; characterName?: string; name?: string; id: string }) {
  return asset.characterName?.trim() || asset.characterId || `未命名角色:${asset.name || asset.id}`;
}

function stateTagForFilter(asset: { stateTag?: string; emotion?: string; actionName?: string; sourceVideoName?: string }) {
  const state = asset.stateTag?.trim();
  if (!state) return '';
  // 旧版本曾把情绪或动作名自动写入状态字段，这些不作为新的手动状态选项。
  if (state === asset.emotion || state === asset.actionName || state === asset.sourceVideoName) return '';
  return state;
}

function referenceCharacterName(asset: ReferenceImageAsset, sourceVideos: SourceVideoAsset[]) {
  return sourceVideos.find((video) => video.referenceImageId === asset.id && video.characterName?.trim())?.characterName?.trim()
    || asset.characterName?.trim()
    || asset.name;
}

function RoleFilterPicker({
  options,
  selectedId,
  onSelect
}: {
  options: Array<{ id: string; name: string; imageUrl: string; shotType: string }>;
  selectedId: string;
  onSelect: (id: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const selected = options.find((option) => option.id === selectedId);

  useEffect(() => {
    if (!open) return;
    const close = () => setOpen(false);
    document.addEventListener('click', close);
    return () => document.removeEventListener('click', close);
  }, [open]);

  return (
    <div className="role-filter-picker" onClick={(event) => event.stopPropagation()}>
      <button className={open ? 'role-filter-trigger open' : 'role-filter-trigger'} onClick={() => setOpen((current) => !current)} type="button">
        {selected ? <img src={absoluteMediaUrl(selected.imageUrl)} alt="" /> : <span className="role-filter-all-icon">全</span>}
        <span>{selected?.name || '全部角色'}</span>
        <b>⌄</b>
      </button>
      {open && (
        <div className="role-filter-menu" role="listbox" aria-label="选择角色">
          <button className={selectedId === 'all' ? 'role-option active' : 'role-option'} onClick={() => { onSelect('all'); setOpen(false); }} type="button">
            <span className="role-option-all-icon">全</span>
            <span><strong>全部角色</strong><small>显示所有人物、视频和骨骼</small></span>
          </button>
          {options.map((option) => (
            <button className={selectedId === option.id ? 'role-option active' : 'role-option'} key={option.id} onClick={() => { onSelect(option.id); setOpen(false); }} type="button">
              <img src={absoluteMediaUrl(option.imageUrl)} alt={option.name} />
              <span><strong>{option.name}</strong><small>{option.shotType} · 作为角色筛选基准图</small></span>
              {selectedId === option.id && <em>已选</em>}
            </button>
          ))}
          {!options.length && <p className="role-filter-empty">还没有人物图片，请先在人物镜头图库中导入或生成。</p>}
        </div>
      )}
    </div>
  );
}

function referenceFormToMetadata(form: ReferenceImageFormState): ReferenceImageMetadataInput {
  return {
    name: form.name.trim() || undefined,
    characterId: form.characterId.trim() || undefined,
    characterName: form.characterName.trim() || form.name.trim() || undefined,
    shotType: form.shotType,
    ageGroup: form.ageGroup.trim() || undefined,
    gender: form.gender.trim() || undefined,
    ethnicity: form.ethnicity.trim() || undefined,
    skinTone: form.skinTone.trim() || undefined,
    hairStyle: form.hairStyle.trim() || undefined,
    hairColor: form.hairColor.trim() || undefined,
    faceShape: form.faceShape.trim() || undefined,
    bodyType: form.bodyType.trim() || undefined,
    style: form.style.trim() || undefined,
    camera: form.camera.trim() || undefined,
    lighting: form.lighting.trim() || undefined,
    clothing: form.clothing.trim() || undefined,
    background: form.background.trim() || undefined,
    tags: splitList(form.tags),
    usageTags: splitList(form.usageTags),
    status: form.status,
    notes: form.notes.trim() || undefined
  };
}

function referenceAssetToForm(asset: ReferenceImageAsset): ReferenceImageFormState {
  return {
    name: asset.name,
    characterId: asset.characterId,
    characterName: asset.characterName,
    shotType: asset.shotType,
    ageGroup: asset.ageGroup,
    gender: asset.gender,
    ethnicity: asset.ethnicity,
    skinTone: asset.skinTone,
    hairStyle: asset.hairStyle,
    hairColor: asset.hairColor,
    faceShape: asset.faceShape,
    bodyType: asset.bodyType,
    style: asset.style,
    camera: asset.camera,
    lighting: asset.lighting,
    clothing: asset.clothing,
    background: asset.background,
    tags: asset.tags.join(', '),
    usageTags: asset.usageTags.join(', '),
    status: asset.status,
    notes: asset.notes ?? ''
  };
}

function referenceFormToGenerateRequest(form: ReferenceGenerateState): GenerateReferenceImagesRequest {
  return {
    ...referenceFormToMetadata(form),
    prompt: form.prompt.trim() || buildReferencePrompt(form),
    negativePrompt: form.negativePrompt.trim() || undefined,
    modelName: form.modelName,
    ratio: form.ratio,
    quality: form.quality === '默认' ? undefined : form.quality,
    resolution: form.resolution === '默认' || form.resolution === '由质量决定' ? undefined : form.resolution,
    count: form.count
  };
}

function splitList(value: string) {
  return value
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);
}

function appendListValue(current: string, value: string) {
  const items = splitList(current);
  if (!items.includes(value)) {
    items.push(value);
  }
  return items.join(', ');
}

function getSelectedImageModel(modelName: string) {
  return imageModelOptions.find((option) => option.value === modelName) ?? imageModelOptions[0];
}

function normalizeImageSetting(value: string, options: string[], fallback: string) {
  return options.includes(value) ? value : fallback;
}

function normalizeImageCount(value: number, options: number[], fallback: number) {
  return options.includes(value) ? value : fallback;
}

function buildReferencePrompt(form: ReferenceImageFormState) {
  const isFullBody = form.shotType === 'full_body';
  const isChild = form.ageGroup === '10岁' || form.ageGroup === '15岁';
  return [
    '生成一张用于后续数字人视频驱动的人物参考照片。',
    `人物设定：${form.ageGroup}，${form.ethnicity}，${form.gender}，${form.skinTone}，${form.faceShape}，${form.hairStyle}，${form.hairColor}。`,
    `镜头与构图：${referenceShotTypeLabels[form.shotType]}，${form.camera}，${isFullBody ? '全身完整入镜，手脚不要裁切，姿态稳定。' : '脸部清晰，五官对称，头部不要被遮挡。'}`,
    `服装与背景：${form.clothing}，${form.background}，${form.lighting}。`,
    `风格：${form.style}，真实人像质感，身份稳定，适合继续生成 4 秒左右的 AI 视频并提取数字人骨骼动作。`,
    isChild ? '年龄表现要自然端正，普通日常服装，不能性感化。' : '',
    '不要多人，不要文字水印，不要墨镜，不要帽子，不要遮挡脸部，不要夸张表情，不要复杂背景，不要畸形手指。'
  ]
    .filter(Boolean)
    .join('\n');
}

function buildVideoPromptFromReference(asset: ReferenceImageAsset) {
  const isBody = asset.shotType === 'full_body' || asset.shotType === 'half_body';
  return [
    `基于这张人物参考图生成一段 4 秒左右的数字人${isBody ? '身体动作' : '面部驱动'}视频。`,
    '保持同一个人物身份，固定镜头，稳定光照，背景不要变化。',
    isBody
      ? '人物保持正面稳定站姿，手脚尽量完整可见，只做自然呼吸和极小重心变化。'
      : '人物保持正脸近景，只做自然呼吸、轻微眨眼和很小的头部微动。',
    '结尾尽量回到接近开头的姿态，方便后续做状态融合。',
    '不要镜头切换，不要镜头缩放，不要多人出现，不要夸张表情，不要明显变脸。'
  ].join('\n');
}

function outputModeFromReference(asset: ReferenceImageAsset): OutputMode {
  if (asset.shotType === 'full_body') {
    return 'body';
  }
  if (asset.shotType === 'half_body') {
    return 'face_and_body';
  }
  return 'face';
}

function getEmotionColor(emotion?: string) {
  return emotionOptions.find((option) => option.label === emotion)?.color ?? '#7dd3fc';
}

function getModelOptions(provider: VideoProviderId) {
  if (provider === 'jimeng') {
    return jimengModelOptions;
  }
  if (provider === 'libtv') {
    return libtvModelOptions;
  }
  return mockModelOptions;
}

function getCustomModelOption(value: string): VideoModelOption {
  return {
    value,
    label: value,
    vendor: '自定义',
    modeType: 'singleImage2video',
    resolutions: ['720p'],
    defaultResolution: '720p',
    duration: { min: 4, max: 15, default: 4 },
    costByResolution: { '720p': '按平台实际扣除' },
    state: '当前配置中的自定义模型',
    note: '没有内置约束，请确认平台支持该模型和清晰度。'
  };
}

function getSelectedModel(provider: VideoProviderId, modelValue: string) {
  return getModelOptions(provider).find((option) => option.value === modelValue) ?? getCustomModelOption(modelValue);
}

function clampDuration(duration: number, model: VideoModelOption) {
  if (!Number.isFinite(duration)) {
    return model.duration.default;
  }
  return Math.min(model.duration.max, Math.max(model.duration.min, duration));
}

function normalizeResolutionForModel(resolution: string, model: VideoModelOption) {
  return model.resolutions.includes(resolution as ResolutionOption) ? (resolution as ResolutionOption) : model.defaultResolution;
}

function getResolutionCost(model: VideoModelOption, resolution: string) {
  return model.costByResolution[resolution as ResolutionOption] ?? '按平台实际扣除';
}

function getResolutionLabel(resolution: ResolutionOption) {
  return resolution === '4k' ? '4K' : resolution;
}

function buildOptimizedPrompt(form: CreateJobRequest) {
  const action = form.action || '中性待机眨眼循环';
  const expression = form.expression || '中性平静';
  const modeText = outputModeLabels[form.outputMode] ?? '面部驱动';
  const base = form.prompt.trim();
  const compactBase = base ? `核心需求：${base}` : `核心需求：生成一段 ${form.duration || 4} 秒左右的数字人${modeText}视频。`;

  return [
    compactBase,
    `动作目标：${action}。情绪状态：${expression}。`,
    '画面要求：保持同一个人物身份，固定镜头，稳定光照，背景不要变化。',
    '驱动要求：动作幅度自然克制，面部和身体不要漂移，手部和脸部保持清晰。',
    '循环要求：结尾尽量回到接近开头的姿态，方便后续做状态融合。',
    '禁止内容：不要镜头切换，不要镜头缩放，不要多人出现，不要夸张表情，不要明显变脸。'
  ].join('\n');
}

function normalizeActionCategory(value?: string) {
  if (!value || value === '未分类') {
    return 'uncategorized';
  }

  const normalized = value.trim().toLowerCase();
  if (normalized === 'face_and_body') {
    return 'face_body';
  }
  if (normalized === 'face' || normalized === 'body' || normalized === 'face_body' || normalized === 'gesture' || normalized === 'idle' || normalized === 'speech') {
    return normalized;
  }
  return normalized;
}

function getActionCategoryLabel(value?: string) {
  const normalized = normalizeActionCategory(value);
  if (normalized === 'uncategorized') {
    return '未分类';
  }
  return actionCategoryOptions.find((option) => option.value === normalized)?.label ?? value ?? '未分类';
}

function displayTag(tag: string) {
  return commonTagLabels[tag.trim().toLowerCase()] ?? tag;
}

function displayFreeText(value?: string) {
  return (value ?? '')
    .replace(/\bsingleImage2video\b/gi, '单张图片生成视频')
    .replace(/\bdigital-human\b/gi, '数字人')
    .replace(/\bstate-blend\b/gi, '状态融合')
    .replace(/\bface-driving\b/gi, '面部驱动')
    .replace(/\bneutral\b/gi, '中性')
    .replace(/\bidle\b/gi, '待机')
    .replace(/\bblink\b/gi, '眨眼')
    .replace(/\bloop\b/gi, '循环')
    .replace(/(\d+(?:\.\d+)?)s\b/gi, '$1 秒');
}

function displayName(value?: string) {
  const raw = value?.trim();
  if (!raw) {
    return '未命名素材';
  }

  const normalized = raw.toLowerCase();
  if (normalized.includes('neutral') && normalized.includes('idle') && normalized.includes('blink')) {
    return '中性待机眨眼循环';
  }

  const ignoredTokens = new Set(['libtv', 'jimeng', 'dreamina', 'ai', 'generated', 'source']);
  const translated = raw
    .split(/[\s_-]+/)
    .map((token) => token.trim().toLowerCase())
    .filter(Boolean)
    .filter((token) => !ignoredTokens.has(token))
    .map((token) => commonTagLabels[token] ?? '')
    .filter(Boolean);

  return translated.length ? translated.join('') : raw;
}

function getProviderLabel(provider?: SourceVideoAsset['provider']) {
  if (!provider) {
    return '未记录';
  }
  if (provider === 'manual') {
    return '手动入库';
  }
  return providerLabels[provider] ?? provider;
}

function hasTagLike(asset: SourceVideoAsset, values: string[]) {
  const text = [asset.actionCategory, asset.actionName, asset.name, asset.emotion, ...asset.tags, ...asset.usageTags]
    .filter(Boolean)
    .join(' ')
    .toLowerCase();
  return values.some((value) => text.includes(value.toLowerCase()));
}

function matchesSourceFilter(asset: SourceVideoAsset, filter: SourceFilterKey) {
  if (filter === 'all') {
    return true;
  }

  const category = normalizeActionCategory(asset.actionCategory);
  if (filter === 'uncategorized') {
    return category === 'uncategorized';
  }
  if (filter === 'face') {
    return category === 'face' || category === 'face_body' || hasTagLike(asset, ['面部', '正脸', '眨眼']);
  }
  if (filter === 'body') {
    return category === 'body' || category === 'face_body' || hasTagLike(asset, ['身体', '全身']);
  }
  if (filter === 'idle') {
    return category === 'idle' || hasTagLike(asset, ['待机', '循环', 'idle', 'loop']);
  }
  if (filter === 'gesture') {
    return category === 'gesture' || hasTagLike(asset, ['手势', '挥手', 'gesture']);
  }
  return category === filter;
}

function matchesReferenceFilter(asset: ReferenceImageAsset, filter: ReferenceFilterKey) {
  if (filter === 'all') {
    return true;
  }
  if (filter === 'ready') {
    return asset.status === 'ready';
  }
  if (filter === 'generated') {
    return asset.sourceType === 'libtv_generated';
  }
  if (filter === 'manual') {
    return asset.sourceType === 'upload' || asset.sourceType === 'linked_file';
  }
  return asset.shotType === filter;
}

function matchesReferenceSearch(asset: ReferenceImageAsset, keyword: string) {
  const term = keyword.trim().toLowerCase();
  if (!term) {
    return true;
  }

  const text = [
    asset.name,
    asset.ageGroup,
    asset.gender,
    asset.ethnicity,
    asset.skinTone,
    asset.hairStyle,
    asset.hairColor,
    asset.faceShape,
    asset.bodyType,
    asset.style,
    asset.camera,
    asset.lighting,
    asset.clothing,
    asset.background,
    asset.provider,
    asset.status,
    ...asset.tags,
    ...asset.usageTags
  ]
    .filter(Boolean)
    .join(' ')
    .toLowerCase();
  return text.includes(term);
}

function matchesSearch(asset: SourceVideoAsset, keyword: string) {
  const term = keyword.trim().toLowerCase();
  if (!term) {
    return true;
  }

  const text = [
    asset.name,
    asset.actionName,
    asset.actionCategory,
    asset.emotion,
    asset.provider,
    asset.status,
    asset.videoPath,
    ...asset.tags,
    ...asset.usageTags
  ]
    .filter(Boolean)
    .join(' ')
    .toLowerCase();
  return text.includes(term);
}

function formatDuration(seconds?: number) {
  return seconds ? `${seconds.toFixed(1)} 秒` : '时长未检测';
}

function formatVideoMeta(asset: SourceVideoAsset) {
  const size = asset.metadata?.width && asset.metadata?.height ? `${asset.metadata.width} x ${asset.metadata.height}` : '尺寸未检测';
  const fps = asset.metadata?.fps ? `${asset.metadata.fps.toFixed(0)} 帧/秒` : '帧率未检测';
  return `${size} · ${fps}`;
}

function getJobCostDisplay(job: JobRecord) {
  const actualCostLog = job.logs.find((log) => /本次消耗 credit[：:]/i.test(log));
  const actualCost = actualCostLog?.match(/本次消耗 credit[：:]\s*([\d.]+)/i)?.[1];
  return actualCost ? `实际 ${actualCost} 点` : job.input.estimatedCost || '旧任务未记录';
}

function ZoomableImagePreview({ src, alt }: { src: string; alt: string }) {
  const viewerRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<{ pointerId: number; x: number; y: number; startX: number; startY: number } | null>(null);
  const resizeCleanupRef = useRef<(() => void) | null>(null);
  const [scale, setScale] = useState(1);
  const [position, setPosition] = useState({ x: 0, y: 0 });
  const [viewerSize, setViewerSize] = useState<{ width: number | null; height: number }>({ width: null, height: 520 });

  useEffect(() => {
    setScale(1);
    setPosition({ x: 0, y: 0 });
    setViewerSize({ width: null, height: 520 });
  }, [src]);

  useEffect(() => () => resizeCleanupRef.current?.(), []);

  function updateScale(nextScale: number, anchor?: { x: number; y: number }) {
    const normalized = Math.min(5, Math.max(0.25, Number(nextScale.toFixed(2))));
    if (anchor && scale !== normalized && scale > 0) {
      setPosition((currentPosition) => ({
        x: anchor.x - ((anchor.x - currentPosition.x) * normalized) / scale,
        y: anchor.y - ((anchor.y - currentPosition.y) * normalized) / scale
      }));
    }
    setScale(normalized);
    if (normalized <= 1) {
      setPosition({ x: 0, y: 0 });
    }
  }

  function handleWheel(event: React.WheelEvent<HTMLDivElement>) {
    event.preventDefault();
    event.stopPropagation();
    const rect = event.currentTarget.getBoundingClientRect();
    const anchor = {
      x: event.clientX - (rect.left + rect.width / 2),
      y: event.clientY - (rect.top + rect.height / 2)
    };
    updateScale(scale + (event.deltaY < 0 ? 0.2 : -0.2), anchor);
  }

  function handlePointerDown(event: React.PointerEvent<HTMLDivElement>) {
    if (scale === 1) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    dragRef.current = { pointerId: event.pointerId, x: position.x, y: position.y, startX: event.clientX, startY: event.clientY };
  }

  function handlePointerMove(event: React.PointerEvent<HTMLDivElement>) {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    setPosition({ x: drag.x + event.clientX - drag.startX, y: drag.y + event.clientY - drag.startY });
  }

  function handlePointerUp(event: React.PointerEvent<HTMLDivElement>) {
    if (dragRef.current?.pointerId !== event.pointerId) return;
    dragRef.current = null;
    event.currentTarget.releasePointerCapture(event.pointerId);
  }

  function handleResizeStart(event: React.PointerEvent<HTMLButtonElement>) {
    const viewer = viewerRef.current;
    if (!viewer) return;
    event.preventDefault();
    event.stopPropagation();
    const rect = viewer.getBoundingClientRect();
    const startX = event.clientX;
    const startY = event.clientY;
    const parentWidth = viewer.parentElement?.clientWidth || rect.width;
    const handleMove = (moveEvent: PointerEvent) => {
      setViewerSize({
        width: Math.min(parentWidth, Math.max(320, rect.width + moveEvent.clientX - startX)),
        height: Math.min(1200, Math.max(240, rect.height + moveEvent.clientY - startY))
      });
    };
    const cleanup = () => {
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerup', cleanup);
      window.removeEventListener('pointercancel', cleanup);
      resizeCleanupRef.current = null;
    };
    resizeCleanupRef.current?.();
    resizeCleanupRef.current = cleanup;
    window.addEventListener('pointermove', handleMove);
    window.addEventListener('pointerup', cleanup);
    window.addEventListener('pointercancel', cleanup);
  }

  function resetViewer() {
    setViewerSize({ width: null, height: 520 });
    updateScale(1);
  }

  return (
    <div
      ref={viewerRef}
      className="image-viewer"
      style={{ width: viewerSize.width ? `${viewerSize.width}px` : '100%', height: `${viewerSize.height}px` }}
    >
      <div
        className={scale !== 1 ? 'image-viewer-viewport zoomed' : 'image-viewer-viewport'}
        onWheel={handleWheel}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
      >
        <img src={src} alt={alt} draggable={false} style={{ transform: `translate(${position.x}px, ${position.y}px) scale(${scale})` }} />
      </div>
      <div className="image-viewer-controls" aria-label="图片查看控制">
        <button type="button" title="缩小图片" aria-label="缩小图片" onClick={() => updateScale(scale - 0.2)}>−</button>
        <span>{Math.round(scale * 100)}%</span>
        <button type="button" title="放大图片" aria-label="放大图片" onClick={() => updateScale(scale + 0.2)}>+</button>
        <button type="button" title="恢复完整视图" aria-label="恢复完整视图" onClick={() => updateScale(1)}>↺</button>
      </div>
      <button
        className="image-viewer-resize-handle"
        type="button"
        title="拖动调整预览窗口大小，双击恢复默认大小"
        aria-label="调整预览窗口大小"
        onPointerDown={handleResizeStart}
        onDoubleClick={resetViewer}
      >
        ↘
      </button>
    </div>
  );
}

function PromptPresetLibrary({ onApply, managedPresets }: { onApply: (preset: VideoPromptPreset) => void; managedPresets: ManagedPromptPreset[] }) {
  const [activeCategory, setActiveCategory] = useState('all');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [favorites, setFavorites] = useState<string[]>(() => {
    try {
      return JSON.parse(window.localStorage.getItem('ai2mhrig-video-prompt-favorites') || '[]') as string[];
    } catch {
      return [];
    }
  });

  const allPresets = useMemo(() => [...managedPresets, ...videoPromptPresets], [managedPresets]);
  const categories = useMemo(() => [
    ...videoPromptCategories,
    ...Array.from(new Map(managedPresets.map((preset) => [preset.category, { id: preset.category, label: `助手 · ${preset.groupName}` }])).values())
  ], [managedPresets]);
  const filteredPresets = useMemo(() => {
    const term = search.trim().toLowerCase();
    return allPresets.filter((preset) => {
      const categoryMatches =
        activeCategory === 'all' ||
        (activeCategory === 'favorites' ? favorites.includes(preset.id) : preset.category === activeCategory);
      const searchMatches = !term || `${preset.label} ${preset.prompt} ${preset.action}`.toLowerCase().includes(term);
      return categoryMatches && searchMatches;
    });
  }, [activeCategory, allPresets, favorites, search]);

  const pageSize = 20;
  const totalPages = Math.max(1, Math.ceil(filteredPresets.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const visiblePresets = filteredPresets.slice((safePage - 1) * pageSize, safePage * pageSize);

  function toggleFavorite(presetId: string) {
    setFavorites((current) => {
      const next = current.includes(presetId) ? current.filter((id) => id !== presetId) : [...current, presetId];
      window.localStorage.setItem('ai2mhrig-video-prompt-favorites', JSON.stringify(next));
      return next;
    });
  }

  function changeCategory(category: string) {
    setActiveCategory(category);
    setPage(1);
  }

  return (
    <div className="prompt-preset-library">
      <div className="prompt-library-toolbar">
        <input
          value={search}
          onChange={(event) => { setSearch(event.target.value); setPage(1); }}
          placeholder="搜索动作、情绪或用途"
        />
        <span>共 {allPresets.length} 条预设</span>
      </div>
      <div className="prompt-category-tabs">
        <button type="button" className={activeCategory === 'favorites' ? 'active favorite' : 'favorite'} onClick={() => changeCategory('favorites')}>
          ♥ 常用 {favorites.length}
        </button>
        <button type="button" className={activeCategory === 'all' ? 'active' : ''} onClick={() => changeCategory('all')}>全部</button>
        {categories.map((category) => (
          <button key={category.id} type="button" className={activeCategory === category.id ? 'active' : ''} onClick={() => changeCategory(category.id)}>
            {category.label}
          </button>
        ))}
      </div>
      {visiblePresets.length ? (
        <div className="prompt-preset-grid">
          {visiblePresets.map((preset) => {
            const favorite = favorites.includes(preset.id);
            return (
              <article key={preset.id} className="prompt-preset-item">
                <button className="prompt-preset-apply" type="button" onClick={() => onApply(preset)}>
                  <strong>{preset.label}</strong>
                  <small>{preset.prompt.split('\n')[2]}</small>
                </button>
                <button
                  className={favorite ? 'favorite-button active' : 'favorite-button'}
                  type="button"
                  title={favorite ? '取消常用' : '加入常用'}
                  aria-label={favorite ? `取消收藏 ${preset.label}` : `收藏 ${preset.label}`}
                  onClick={() => toggleFavorite(preset.id)}
                >
                  {favorite ? '♥' : '♡'}
                </button>
              </article>
            );
          })}
        </div>
      ) : (
        <p className="empty-state">这个分类还没有收藏的预设。</p>
      )}
      {totalPages > 1 && (
        <div className="pagination-row">
          <button type="button" disabled={safePage <= 1} onClick={() => setPage((current) => Math.max(1, current - 1))}>上一页</button>
          <span>第 {safePage} / {totalPages} 页</span>
          <button type="button" disabled={safePage >= totalPages} onClick={() => setPage((current) => Math.min(totalPages, current + 1))}>下一页</button>
        </div>
      )}
    </div>
  );
}

function PromptPresetAgentPanel({
  form,
  status,
  onCreated,
  onApplyParameters
}: {
  form: CreateJobRequest;
  status: PromptAgentStatus | null;
  onCreated: (presets: ManagedPromptPreset[]) => void;
  onApplyParameters: (patch: PromptAgentGenerateResponse['parameterPatch']) => void;
}) {
  const [message, setMessage] = useState('我需要一个焦虑的提示词预设组，适合面部数字人驱动。');
  const [count, setCount] = useState(10);
  const [isGenerating, setIsGenerating] = useState(false);
  const [error, setError] = useState('');
  const [history, setHistory] = useState<Array<{ role: 'user' | 'agent'; text: string }>>([]);
  const [result, setResult] = useState<PromptAgentGenerateResponse | null>(null);

  async function generate() {
    if (!message.trim()) return;
    setError('');
    setIsGenerating(true);
    setHistory((current) => [...current, { role: 'user', text: message.trim() }]);
    try {
      const response = await generateManagedPromptPresets({
        message: message.trim(),
        count,
        currentParameters: {
          action: form.action,
          expression: form.expression,
          outputMode: form.outputMode,
          stateTag: form.stateTag,
          duration: form.duration,
          resolution: form.resolution,
          aspectRatio: form.aspectRatio,
          camera: form.camera,
          style: form.style
        }
      });
      setResult(response);
      onCreated(response.presets);
      setHistory((current) => [...current, { role: 'agent', text: `已生成并保存“${response.groupName}”，共 ${response.presets.length} 条预设。` }]);
    } catch (agentError) {
      const text = agentError instanceof Error ? agentError.message : String(agentError);
      setError(text);
      setHistory((current) => [...current, { role: 'agent', text: `生成失败：${text}` }]);
    } finally {
      setIsGenerating(false);
    }
  }

  return <section className="panel prompt-agent-panel">
    <div className="panel-title compact-title">
      <div><h2>提示词预设助手</h2><p>只管理提示词预设和当前视频参数建议。</p></div>
      <span className={status?.configured ? 'agent-ready' : 'agent-offline'}>{status?.configured ? '已连接' : '待配置'}</span>
    </div>
    <div className="agent-model-line"><span>{status?.provider === 'local' ? '本地模型' : '在线模型'}</span><strong>{status?.model ?? '正在读取'}</strong></div>
    <div className="agent-chat-history">
      {!history.length && <p>例如：我需要一个焦虑的提示词预设组，生成 10 条用于面部驱动的不同表现。</p>}
      {history.map((item, index) => <div className={`agent-message ${item.role}`} key={`${item.role}-${index}`}><span>{item.role === 'user' ? '你' : '助手'}</span><p>{item.text}</p></div>)}
    </div>
    <label className="agent-request-field"><span>告诉助手你的预设需求</span><textarea value={message} onChange={(event) => setMessage(event.target.value)} rows={4} /></label>
    <div className="agent-request-actions"><label><span>生成数量</span><select value={count} onChange={(event) => setCount(Number(event.target.value))}>{[3, 5, 10, 15, 20].map((value) => <option key={value} value={value}>{value} 条</option>)}</select></label><button className="primary-button compact" disabled={isGenerating || !status?.configured} onClick={() => void generate()} type="button">{isGenerating ? '正在生成' : '生成预设组'}</button></div>
    {result && <div className="agent-result-card"><strong>{result.groupName}</strong><p>{result.groupDescription}</p><span>已保存 {result.presets.length} 条预设，已加入页面预设库。</span><button className="ghost-button" onClick={() => onApplyParameters(result.parameterPatch)} type="button">应用建议参数到当前视频</button></div>}
    {!status?.configured && <details className="agent-config-note"><summary>配置在线或本地模型</summary><p>{status?.detail}</p><code>PROMPT_AGENT_PROVIDER=openai</code><code>PROMPT_AGENT_MODEL=gpt-5.6-luna</code><code>OPENAI_API_KEY=你的密钥</code><p>本地模型可改为 <code>PROMPT_AGENT_PROVIDER=local</code>，并填写兼容地址、模型名称和密钥。</p></details>}
    {error && <p className="error-text">{error}</p>}
  </section>;
}

export default function App() {
  const [activePage, setActivePage] = useState<PageKey>('dashboard');
  const [workspaceMode, setWorkspaceMode] = useState<'standard' | 'nodes'>(() =>
    window.localStorage.getItem('ai2mhrig-workspace-mode') === 'nodes' ? 'nodes' : 'standard'
  );
  const [form, setForm] = useState<CreateJobRequest>(initialForm);
  const [image, setImage] = useState<File | null>(null);
  const [preview, setPreview] = useState<string>('');
  const [jobs, setJobs] = useState<JobRecord[]>([]);
  const [conversionJobs, setConversionJobs] = useState<ConversionJob[]>([]);
  const [conversionCapabilities, setConversionCapabilities] = useState<ConversionCapabilitiesResponse | null>(null);
  const [motionAssets, setMotionAssets] = useState<MotionAsset[]>([]);
  const [referenceImages, setReferenceImages] = useState<ReferenceImageAsset[]>([]);
  const [sourceVideos, setSourceVideos] = useState<SourceVideoAsset[]>([]);
  const [activeJobId, setActiveJobId] = useState<string>('');
  const [activeConversionId, setActiveConversionId] = useState<string>('');
  const [selectedMotionAssetId, setSelectedMotionAssetId] = useState<string>('');
  const [conversionSourceId, setConversionSourceId] = useState<string>('');
  const [selectedReferenceImageId, setSelectedReferenceImageId] = useState<string>('');
  const [selectedAssetId, setSelectedAssetId] = useState<string>('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string>('');
  const [provider, setProvider] = useState<string>('loading');
  const [providerSettings, setProviderSettings] = useState<ProviderSettings | null>(null);
  const [providerMessage, setProviderMessage] = useState('');
  const [characterFilter, setCharacterFilter] = useState('all');
  const [stateFilter, setStateFilter] = useState('all');

  const characterOptions = useMemo(() => {
    const values = new Map<string, { id: string; name: string; imageUrl: string; shotType: string }>();
    referenceImages.forEach((asset) => {
      const name = referenceCharacterName(asset, sourceVideos);
      const id = name;
      if (!values.has(id)) values.set(id, { id, name, imageUrl: asset.imageUrl, shotType: referenceShotTypeLabels[asset.shotType] || asset.shotType });
    });
    sourceVideos.forEach((asset) => {
      const name = asset.characterName?.trim();
      if (!name || values.has(name)) return;
      const reference = referenceImages.find((image) => image.id === asset.referenceImageId || image.id === asset.characterId);
      values.set(name, {
        id: name,
        name,
        imageUrl: reference?.imageUrl || asset.referenceImageUrl || asset.videoUrl,
        shotType: reference ? (referenceShotTypeLabels[reference.shotType] || reference.shotType) : '视频关联图'
      });
    });
    return Array.from(values.values()).sort((a, b) => a.name.localeCompare(b.name, 'zh-CN'));
  }, [referenceImages, sourceVideos]);
  const stateOptions = useMemo(() => Array.from(new Set([
    ...sourceVideos.filter((asset) => characterFilter === 'all' || characterKey(asset) === characterFilter).map(stateTagForFilter),
    ...motionAssets.filter((asset) => characterFilter === 'all' || characterKey(asset) === characterFilter).map(stateTagForFilter)
  ].filter((value): value is string => Boolean(value)))).sort((a, b) => a.localeCompare(b, 'zh-CN')), [characterFilter, motionAssets, sourceVideos]);
  const visibleReferenceImages = useMemo(() => referenceImages.filter((asset) => characterFilter === 'all' || referenceCharacterName(asset, sourceVideos) === characterFilter), [characterFilter, referenceImages, sourceVideos]);
  const visibleSourceVideos = useMemo(() => sourceVideos.filter((asset) => {
    const characterMatches = characterFilter === 'all' || characterKey(asset) === characterFilter;
    const stateMatches = stateFilter === 'all' || asset.stateTag === stateFilter;
    return characterMatches && stateMatches;
  }), [characterFilter, sourceVideos, stateFilter]);
  const visibleMotionAssets = useMemo(() => motionAssets.filter((asset) => {
    const characterMatches = characterFilter === 'all' || characterKey(asset) === characterFilter;
    const stateMatches = stateFilter === 'all' || asset.stateTag === stateFilter;
    return characterMatches && stateMatches;
  }), [characterFilter, motionAssets, stateFilter]);

  const activeJob = useMemo(
    () => jobs.find((job) => job.jobId === activeJobId) ?? jobs[0],
    [activeJobId, jobs]
  );
  const activeConversion = useMemo(
    () => conversionJobs.find((job) => job.id === activeConversionId) ?? conversionJobs[0],
    [activeConversionId, conversionJobs]
  );
  const selectedAsset = useMemo(
    () => visibleSourceVideos.find((asset) => asset.id === selectedAssetId) ?? visibleSourceVideos[0],
    [selectedAssetId, visibleSourceVideos]
  );
  const selectedReferenceImage = useMemo(
    () => visibleReferenceImages.find((asset) => asset.id === selectedReferenceImageId) ?? visibleReferenceImages[0],
    [selectedReferenceImageId, visibleReferenceImages]
  );
  const selectedMotionAsset = useMemo(
    () => visibleMotionAssets.find((asset) => asset.id === selectedMotionAssetId) ?? visibleMotionAssets[0],
    [selectedMotionAssetId, visibleMotionAssets]
  );

  const runningJobs = jobs.filter((job) => ['pending', 'generating_video', 'converting_ue'].includes(job.status));
  const failedJobs = jobs.filter((job) => job.status === 'failed');
  const activeConversionIds = useMemo(
    () => conversionJobs
      .filter((job) => ['queued', 'preparing', 'running_ue'].includes(job.status))
      .map((job) => job.id),
    [conversionJobs]
  );
  const activeConversionPollingKey = activeConversionIds.join('|');

  useEffect(() => {
    void refreshAll();
  }, []);

  useEffect(() => {
    window.localStorage.setItem('ai2mhrig-workspace-mode', workspaceMode);
  }, [workspaceMode]);

  useEffect(() => {
    if (!activeJob || !['pending', 'generating_video', 'converting_ue'].includes(activeJob.status)) {
      return;
    }

    const timer = window.setInterval(async () => {
      const updated = await getJob(activeJob.jobId);
      setJobs((current) => current.map((job) => (job.jobId === updated.jobId ? updated : job)));
      if (updated.status === 'video_ready' || updated.status === 'completed') {
        await refreshSourceVideos();
      }
    }, 1500);

    return () => window.clearInterval(timer);
  }, [activeJob]);

  useEffect(() => {
    if (!activeConversionIds.length) {
      return;
    }

    async function pollActiveConversions() {
      try {
        const updatedJobs = await Promise.all(activeConversionIds.map((jobId) => getConversionJob(jobId)));
        const updatedById = new Map(updatedJobs.map((job) => [job.id, job]));
        setConversionJobs((current) => current.map((job) => updatedById.get(job.id) ?? job));
        if (updatedJobs.some((job) => job.status === 'completed')) {
          await Promise.all([refreshSourceVideos(), refreshMotionAssets()]);
        }
        if (updatedJobs.some((job) => job.status === 'completed' || job.status === 'failed')) {
          setConversionCapabilities(await getConversionCapabilities());
        }
      } catch {
        // The next interval retries transient API or UE startup failures.
      }
    }

    void pollActiveConversions();
    const timer = window.setInterval(() => void pollActiveConversions(), 2000);

    return () => window.clearInterval(timer);
  }, [activeConversionPollingKey]);

  async function refreshAll() {
    await Promise.all([
      getHealth().then((health) => setProvider(health.provider)).catch(() => setProvider('offline')),
      refreshJobs(),
      refreshConversions(),
      refreshMotionAssets(),
      refreshReferenceImages(),
      refreshSourceVideos(),
      getConversionCapabilities().then(setConversionCapabilities),
      getProviderSettings().then((settings) => {
        setProviderSettings(settings);
        setForm((current) => ({ ...current, provider: current.provider ?? settings.activeProvider }));
      })
    ]);
  }

  async function refreshJobs() {
    const loaded = await listJobs();
    setJobs(loaded);
    if (loaded[0] && !activeJobId) {
      setActiveJobId(loaded[0].jobId);
    }
  }

  async function refreshSourceVideos() {
    const loaded = await listSourceVideos();
    setSourceVideos(loaded);
    if (loaded[0] && !selectedAssetId) {
      setSelectedAssetId(loaded[0].id);
    }
  }

  async function refreshConversions() {
    const loaded = await listConversionJobs();
    setConversionJobs(loaded);
    if (loaded[0] && !activeConversionId) {
      setActiveConversionId(loaded[0].id);
    }
  }

  async function refreshMotionAssets() {
    const loaded = await listMotionAssets();
    setMotionAssets(loaded);
    if (loaded[0] && !selectedMotionAssetId) {
      setSelectedMotionAssetId(loaded[0].id);
    }
  }

  async function refreshReferenceImages() {
    const loaded = await listReferenceImages();
    setReferenceImages(loaded);
    if (loaded[0] && !selectedReferenceImageId) {
      setSelectedReferenceImageId(loaded[0].id);
    }
  }

  function handleOpenConversion(asset: SourceVideoAsset) {
    setSelectedAssetId(asset.id);
    setConversionSourceId(asset.id);
    setActivePage('conversionQueue');
  }

  function updateForm<K extends keyof CreateJobRequest>(key: K, value: CreateJobRequest[K]) {
    setForm((current) => ({ ...current, [key]: value }));
  }

  function handleImageChange(file: File | null) {
    setImage(file);
    if (preview.startsWith('blob:')) {
      URL.revokeObjectURL(preview);
    }
    setPreview(file ? URL.createObjectURL(file) : '');
  }

  async function handleUseReferenceImage(asset: ReferenceImageAsset) {
    setError('');
    const response = await fetch(absoluteMediaUrl(asset.imageUrl));
    if (!response.ok) {
      setError('读取人物镜头图失败，请先确认图片文件还在本地。');
      return;
    }

    const blob = await response.blob();
    const extension = asset.imagePath.match(/\.(png|jpe?g|webp|gif|bmp)$/i)?.[0] ?? '.png';
    const file = new File([blob], `${asset.id}${extension}`, { type: blob.type || 'image/png' });
    setImage(file);
    if (preview.startsWith('blob:')) {
      URL.revokeObjectURL(preview);
    }
    setPreview(asset.imageUrl);
    setForm((current) => ({
      ...current,
      prompt: buildVideoPromptFromReference(asset),
      negativePrompt: '镜头切换，镜头缩放，大幅转头，张嘴说话，夸张表情，运动模糊，身份漂移，背景变化，多人出现，手指变形',
      character: `${asset.ageGroup} ${asset.ethnicity} ${asset.gender}，${asset.skinTone}，${asset.hairStyle}`,
      characterId: asset.characterId || asset.id,
      characterName: asset.characterName || asset.name,
      referenceImageId: asset.id,
      stateTag: '',
      action: asset.shotType === 'full_body' ? '全身站姿待机循环' : '中性待机眨眼循环',
      expression: '中性平静',
      camera: asset.camera,
      style: `${asset.style}，${asset.lighting}，${asset.background}`,
      outputMode: outputModeFromReference(asset)
    }));
    setActivePage('stage1');
  }

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    setError('');

    if (!image) {
      setError('请先上传一张参考图片。');
      return;
    }

    setIsSubmitting(true);
    try {
      if (providerSettings) {
        const saved = await saveProviderSettings(providerSettings);
        setProviderSettings(saved);
        setProvider(saved.activeProvider);
      }
      const activeProvider = (form.provider ?? providerSettings?.activeProvider ?? 'libtv') as VideoProviderId;
      const modelName =
        activeProvider === 'jimeng'
          ? providerSettings?.jimeng.modelVersion ?? form.modelName
          : activeProvider === 'libtv'
            ? providerSettings?.libtv.modelName ?? form.modelName
            : mockModelOptions[0].value;
      const model = getSelectedModel(activeProvider, modelName || '');
      const job = await createJob(
        {
          ...form,
          modelName,
          aspectRatio: activeProvider === 'jimeng' ? '跟随输入图片' : form.aspectRatio || providerSettings?.libtv.ratio || '16:9',
          estimatedCost: getResolutionCost(model, form.resolution)
        },
        image
      );
      setJobs((current) => [job, ...current]);
      setActiveJobId(job.jobId);
      setActivePage('stage1');
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : String(submitError));
    } finally {
      setIsSubmitting(false);
    }
  }

  async function handleSaveProviderSettings(settings: ProviderSettings) {
    const saved = await saveProviderSettings(settings);
    setProviderSettings(saved);
    setProvider(saved.activeProvider);
    setProviderMessage('平台配置已保存。');
    setForm((current) => ({ ...current, provider: saved.activeProvider }));
  }

  return (
    <main className={workspaceMode === 'nodes' ? 'studio-shell nodes-mode' : 'studio-shell'}>
      <aside className="sidebar">
        <div className="brand-block">
          <span className="brand-mark">AI</span>
          <div>
            <strong>AI2MHrig 工作台</strong>
            <small>数字人动作素材生产线</small>
          </div>
        </div>

        <nav className="nav-list" aria-label="主导航">
          {navItems.map((item) => (
            <button
              key={item.key}
              type="button"
              className={activePage === item.key ? 'nav-item active' : 'nav-item'}
              onClick={() => {
                setActivePage(item.key);
                setWorkspaceMode('standard');
              }}
            >
              <span>{item.label}</span>
              <small>{item.description}</small>
            </button>
          ))}
        </nav>

        <div className="sidebar-footer">
          <small>当前视频平台</small>
          <strong>{providerLabels[(provider as VideoProviderId) || 'mock'] ?? provider}</strong>
        </div>
      </aside>

      <section className="workspace">
        <header className="topbar">
          <div>
            <p className="eyebrow">本地优先的数字人动作素材生产线</p>
            <h1>{workspaceMode === 'nodes' ? '节点工作流' : navItems.find((item) => item.key === activePage)?.label}</h1>
          </div>
          <div className="topbar-center">
            <div className="workspace-mode-tabs" aria-label="工作台显示方式">
              <button className={workspaceMode === 'standard' ? 'active' : ''} onClick={() => setWorkspaceMode('standard')} type="button">标准工作台</button>
              <button className={workspaceMode === 'nodes' ? 'active' : ''} onClick={() => setWorkspaceMode('nodes')} type="button">节点工作流</button>
            </div>
            <div className="global-asset-filters" aria-label="角色和状态筛选">
              <label><span>角色</span><RoleFilterPicker options={characterOptions} selectedId={characterFilter} onSelect={(id) => { setCharacterFilter(id); setStateFilter('all'); }} /></label>
              <label><span>状态分类</span><select value={stateFilter} onChange={(event) => setStateFilter(event.target.value)}><option value="all">全部状态</option>{stateOptions.map((state) => <option key={state} value={state}>{state}</option>)}</select></label>
              {(characterFilter !== 'all' || stateFilter !== 'all') && <button className="filter-clear-button" onClick={() => { setCharacterFilter('all'); setStateFilter('all'); }} type="button">清除筛选</button>}
            </div>
          </div>
          <div className="topbar-actions">
            <button type="button" className="ghost-button" onClick={() => void refreshAll()}>
              刷新
            </button>
            <button type="button" className="primary-button compact" onClick={() => setActivePage('stage1')}>
              新建素材
            </button>
          </div>
        </header>

        {workspaceMode === 'nodes' ? (
          <Suspense fallback={<div className="panel workflow-loading">正在加载节点画布...</div>}>
            <WorkflowCanvas
            metrics={{
              referenceImages: visibleReferenceImages.length,
              sourceVideos: visibleSourceVideos.length,
              conversions: conversionJobs.length,
              motionAssets: visibleMotionAssets.length
            }}
            referenceImages={visibleReferenceImages}
            sourceVideos={visibleSourceVideos}
            motionAssets={visibleMotionAssets}
            providerSettings={providerSettings}
            onDataChanged={refreshAll}
            />
          </Suspense>
        ) : <>
        {activePage === 'dashboard' && (
          <Dashboard
            referenceImages={referenceImages.length}
            totalJobs={jobs.length}
            runningJobs={runningJobs.length}
            sourceVideos={sourceVideos.length}
            failedJobs={failedJobs.length}
            recentJobs={jobs.slice(0, 5)}
            onOpenReferenceImages={() => setActivePage('referenceImages')}
            onOpenStage1={() => setActivePage('stage1')}
            onOpenSourceVideos={() => setActivePage('sourceVideos')}
          />
        )}

        {activePage === 'referenceImages' && (
          <ReferenceImagesPage
            assets={visibleReferenceImages}
            providerSettings={providerSettings}
            selectedAsset={selectedReferenceImage}
            onAssetSelect={setSelectedReferenceImageId}
            onAssetUpdated={(asset) => {
              setReferenceImages((current) => current.map((item) => (item.id === asset.id ? asset : item)));
              setSelectedReferenceImageId(asset.id);
            }}
            onAssetDeleted={(assetId) => {
              setReferenceImages((current) => {
                const next = current.filter((item) => item.id !== assetId);
                setSelectedReferenceImageId(next[0]?.id ?? '');
                return next;
              });
            }}
            onAssetsCreated={(assets) => {
              setReferenceImages((current) => [...assets, ...current]);
              if (assets[0]) {
                setSelectedReferenceImageId(assets[0].id);
              }
            }}
            onUseForVideo={(asset) => void handleUseReferenceImage(asset)}
          />
        )}

        {activePage === 'stage1' && providerSettings && (
          <StageOnePage
            activeJob={activeJob}
            error={error}
            form={form}
            imagePreview={preview}
            isSubmitting={isSubmitting}
            jobs={jobs}
            providerSettings={providerSettings}
            sourceVideos={visibleSourceVideos}
            onImageChange={handleImageChange}
            onJobSelect={setActiveJobId}
            onSubmit={handleSubmit}
            onProviderSettingsChange={setProviderSettings}
            onProviderSettingsSave={handleSaveProviderSettings}
            onRefreshSourceVideos={refreshSourceVideos}
            updateForm={updateForm}
          />
        )}

        {activePage === 'sourceVideos' && (
          <SourceVideosPage
            assets={visibleSourceVideos}
            conversionJobs={conversionJobs}
            selectedAsset={selectedAsset}
            onAssetSelect={setSelectedAssetId}
            onAssetUpdated={(asset) => {
              setSourceVideos((current) => current.map((item) => (item.id === asset.id ? asset : item)));
              setSelectedAssetId(asset.id);
            }}
            onOpenStage1={() => setActivePage('stage1')}
            onOpenConversion={handleOpenConversion}
            onOpenConversionQueue={() => setActivePage('conversionQueue')}
            onConversionsCreated={(createdJobs) => {
              setConversionJobs((current) => [...createdJobs, ...current]);
              if (createdJobs[0]) {
                setActiveConversionId(createdJobs[0].id);
              }
            }}
          />
        )}
        {activePage === 'conversionQueue' && (
          <ConversionQueuePage
            activeJob={activeConversion}
            assets={visibleSourceVideos}
            capabilities={conversionCapabilities}
            jobs={conversionJobs}
            selectedSourceId={conversionSourceId || selectedAsset?.id || ''}
            onJobCreated={(job) => {
              setConversionJobs((current) => [job, ...current]);
              setActiveConversionId(job.id);
            }}
            onJobSelect={setActiveConversionId}
            onSourceSelect={(assetId) => {
              setConversionSourceId(assetId);
              setSelectedAssetId(assetId);
            }}
          />
        )}
        {activePage === 'motionAssets' && (
          <MotionAssetsPage
            assets={visibleMotionAssets}
            selectedAsset={selectedMotionAsset}
            onAssetImported={(asset) => {
              setMotionAssets((current) => [asset, ...current]);
              setSelectedMotionAssetId(asset.id);
            }}
            onAssetSelect={setSelectedMotionAssetId}
            onOpenConversion={(conversionId) => {
              setActiveConversionId(conversionId);
              setActivePage('conversionQueue');
            }}
          />
        )}
        {activePage === 'motionRules' && <PlaceholderPage title="动作规则库" kind="智能自动挑动作的规则" />}
        {activePage === 'settings' && providerSettings && (
          <SettingsPage
            message={providerMessage}
            settings={providerSettings}
            onChange={setProviderSettings}
            onSave={handleSaveProviderSettings}
          />
        )}
        </>}
      </section>
    </main>
  );
}

function Dashboard(props: {
  referenceImages: number;
  totalJobs: number;
  runningJobs: number;
  sourceVideos: number;
  failedJobs: number;
  recentJobs: JobRecord[];
  onOpenReferenceImages: () => void;
  onOpenStage1: () => void;
  onOpenSourceVideos: () => void;
}) {
  return (
    <div className="page-grid">
      <section className="metric-grid">
        <MetricCard label="视频生成任务" value={props.totalJobs} hint="图片到视频的生成任务" />
        <MetricCard label="正在处理" value={props.runningJobs} hint="排队、生成或转换中" />
        <MetricCard label="人物镜头图" value={props.referenceImages} hint="可进入视频生成的参考图" />
        <MetricCard label="源视频素材" value={props.sourceVideos} hint="可打标、可筛选的视频原料" />
        <MetricCard label="失败任务" value={props.failedJobs} hint="需要查看日志后重试" />
      </section>

      <section className="panel wide">
        <div className="panel-title">
          <div>
            <h2>第一阶段主流程</h2>
            <p>图片生成视频、手动上传视频、本地路径导入，都会进入源视频素材库。</p>
          </div>
        </div>
        <div className="pipeline">
          <PipelineStep title="1. 生成镜头图" description="按年龄、族裔、发型、镜头类型组合人物参考图。" status="新增前置" />
          <PipelineStep title="2. 图片生成视频" description="从图库选一张图，进入 4 秒左右的视频生成。" status="当前重点" />
          <PipelineStep title="3. 视频入库" description="生成、上传或导入的视频都会登记成源视频素材。" status="已接入" />
          <PipelineStep title="4. 打标筛选" description="填写动作名、情绪、强度、用途、循环状态。" status="已接入" />
          <PipelineStep title="5. 批量转换" description="后续从素材库多选进入虚幻引擎转换队列。" status="下一阶段" />
        </div>
      </section>

      <section className="panel">
        <div className="panel-title">
          <div>
            <h2>快捷入口</h2>
            <p>先把第一阶段素材池做扎实。</p>
          </div>
        </div>
        <div className="action-list">
          <button type="button" onClick={props.onOpenReferenceImages}>生成人物镜头图</button>
          <button type="button" onClick={props.onOpenStage1}>创建或上传素材</button>
          <button type="button" onClick={props.onOpenSourceVideos}>查看源视频素材库</button>
        </div>
      </section>

      <section className="panel">
        <div className="panel-title">
          <div>
            <h2>最近生成任务</h2>
            <p>图片生成视频任务会自动同步到素材库。</p>
          </div>
        </div>
        <JobMiniList jobs={props.recentJobs} />
      </section>
    </div>
  );
}

function StageOnePage(props: {
  activeJob?: JobRecord;
  error: string;
  form: CreateJobRequest;
  imagePreview: string;
  isSubmitting: boolean;
  jobs: JobRecord[];
  providerSettings: ProviderSettings;
  sourceVideos: SourceVideoAsset[];
  onImageChange: (file: File | null) => void;
  onJobSelect: (jobId: string) => void;
  onSubmit: (event: React.FormEvent) => void;
  onProviderSettingsChange: (settings: ProviderSettings) => void;
  onProviderSettingsSave: (settings: ProviderSettings) => Promise<void>;
  onRefreshSourceVideos: () => Promise<void>;
  updateForm: <K extends keyof CreateJobRequest>(key: K, value: CreateJobRequest[K]) => void;
}) {
  const [managedPresets, setManagedPresets] = useState<ManagedPromptPreset[]>([]);
  const [promptAgentStatus, setPromptAgentStatus] = useState<PromptAgentStatus | null>(null);

  useEffect(() => {
    void Promise.all([listManagedPromptPresets(), getPromptAgentStatus()])
      .then(([presets, status]) => { setManagedPresets(presets); setPromptAgentStatus(status); })
      .catch(() => setPromptAgentStatus({ provider: 'openai', model: '未连接', configured: false, detail: '提示词助手服务暂时不可用。' }));
  }, []);

  function applyAgentParameters(patch: PromptAgentGenerateResponse['parameterPatch']) {
    (Object.entries(patch) as Array<[keyof PromptAgentGenerateResponse['parameterPatch'], string | undefined]>).forEach(([key, value]) => {
      if (value) props.updateForm(key, value as never);
    });
  }

  return (
    <section className="stage-grid">
      <div className="stage-main">
        <ImageToVideoPanel {...props} managedPresets={managedPresets} />
        <ManualVideoPanel onRefreshSourceVideos={props.onRefreshSourceVideos} />
      </div>

      <section className="right-stack">
        <ProviderConfigPanel
          settings={props.providerSettings}
          onChange={props.onProviderSettingsChange}
          onSave={props.onProviderSettingsSave}
        />
        <PromptPresetAgentPanel
          form={props.form}
          status={promptAgentStatus}
          onCreated={(presets) => setManagedPresets((current) => [...presets, ...current.filter((preset) => !presets.some((item) => item.id === preset.id))])}
          onApplyParameters={applyAgentParameters}
        />
        <div className="panel">
          <div className="panel-title">
            <div>
              <h2>任务状态</h2>
              <p>当前任务会自动轮询直到视频生成完成。</p>
            </div>
          </div>
          {props.activeJob ? <JobDetail job={props.activeJob} /> : <p className="empty-state">还没有任务。请先上传图片并生成视频。</p>}
        </div>

        <JobHistoryPanel jobs={props.jobs} activeJobId={props.activeJob?.jobId} onJobSelect={props.onJobSelect} />
      </section>
    </section>
  );
}

function ImageToVideoPanel(props: {
  error: string;
  form: CreateJobRequest;
  imagePreview: string;
  isSubmitting: boolean;
  providerSettings: ProviderSettings;
  onImageChange: (file: File | null) => void;
  onProviderSettingsChange: (settings: ProviderSettings) => void;
  onSubmit: (event: React.FormEvent) => void;
  updateForm: <K extends keyof CreateJobRequest>(key: K, value: CreateJobRequest[K]) => void;
  managedPresets: ManagedPromptPreset[];
}) {
  const selectedProvider = (props.form.provider ?? props.providerSettings.activeProvider) as VideoProviderId;
  const selectedModelValue =
    selectedProvider === 'jimeng'
      ? props.providerSettings.jimeng.modelVersion
      : selectedProvider === 'libtv'
        ? props.providerSettings.libtv.modelName
        : mockModelOptions[0].value;
  const baseModelOptions = getModelOptions(selectedProvider);
  const modelOptions = baseModelOptions.some((option) => option.value === selectedModelValue)
    ? baseModelOptions
    : [getCustomModelOption(selectedModelValue), ...baseModelOptions];
  const selectedModel = getSelectedModel(selectedProvider, selectedModelValue);
  const selectedResolution = normalizeResolutionForModel(props.form.resolution, selectedModel);
  const estimatedCost = getResolutionCost(selectedModel, selectedResolution);
  const ratioOptions = selectedProvider === 'jimeng' ? ['跟随输入图片'] : ['16:9', '9:16', '1:1', '4:3', '3:4'];
  const selectedAspectRatio = ratioOptions.includes(props.form.aspectRatio || '') ? props.form.aspectRatio! : ratioOptions[0];
  const [cropMessage, setCropMessage] = useState('');

  function syncModelSettings(provider: VideoProviderId, model: VideoModelOption, resolution: string = model.defaultResolution, duration = model.duration.default) {
    const safeResolution = normalizeResolutionForModel(resolution, model);
    const safeDuration = clampDuration(duration, model);
    const providerRatioOptions = provider === 'jimeng' ? ['跟随输入图片'] : ['16:9', '9:16', '1:1', '4:3', '3:4'];

    if (provider === 'jimeng') {
      props.onProviderSettingsChange({
        ...props.providerSettings,
        activeProvider: provider,
        jimeng: {
          ...props.providerSettings.jimeng,
          modelVersion: model.value,
          videoResolution: safeResolution,
          duration: safeDuration
        }
      });
    } else if (provider === 'libtv') {
      props.onProviderSettingsChange({
        ...props.providerSettings,
        activeProvider: provider,
        libtv: {
          ...props.providerSettings.libtv,
          modelName: model.value,
          modeType: model.modeType,
          resolution: safeResolution,
          duration: safeDuration
        }
      });
    } else {
      props.onProviderSettingsChange({ ...props.providerSettings, activeProvider: provider });
    }

    props.updateForm('provider', provider);
    props.updateForm('modelName', model.value);
    props.updateForm('resolution', safeResolution);
    props.updateForm('duration', safeDuration);
    props.updateForm('estimatedCost', getResolutionCost(model, safeResolution));
    if (provider === 'jimeng') {
      props.updateForm('aspectRatio', '跟随输入图片');
    } else if (!providerRatioOptions.includes(props.form.aspectRatio || '')) {
      props.updateForm('aspectRatio', provider === 'libtv' ? props.providerSettings.libtv.ratio : '16:9');
    }
  }

  function updateProvider(provider: VideoProviderId) {
    const modelValue =
      provider === 'jimeng'
        ? props.providerSettings.jimeng.modelVersion
        : provider === 'libtv'
          ? props.providerSettings.libtv.modelName
          : mockModelOptions[0].value;
    const model = getSelectedModel(provider, modelValue);
    const resolution =
      provider === 'jimeng'
        ? props.providerSettings.jimeng.videoResolution
        : provider === 'libtv'
          ? props.providerSettings.libtv.resolution
          : props.form.resolution;
    const duration =
      provider === 'jimeng'
        ? props.providerSettings.jimeng.duration
        : provider === 'libtv'
          ? props.providerSettings.libtv.duration
          : props.form.duration;
    syncModelSettings(provider, model, resolution, duration);
  }

  function updateModel(modelValue: string) {
    const model = getSelectedModel(selectedProvider, modelValue);
    syncModelSettings(selectedProvider, model, props.form.resolution, props.form.duration);
  }

  function updateDuration(duration: number) {
    const safeDuration = clampDuration(duration, selectedModel);
    props.updateForm('duration', safeDuration);
    if (selectedProvider === 'jimeng') {
      props.onProviderSettingsChange({
        ...props.providerSettings,
        jimeng: { ...props.providerSettings.jimeng, duration: safeDuration }
      });
    }
    if (selectedProvider === 'libtv') {
      props.onProviderSettingsChange({
        ...props.providerSettings,
        libtv: { ...props.providerSettings.libtv, duration: safeDuration }
      });
    }
  }

  function updateResolution(resolution: string) {
    const safeResolution = normalizeResolutionForModel(resolution, selectedModel);
    props.updateForm('resolution', safeResolution);
    props.updateForm('estimatedCost', getResolutionCost(selectedModel, safeResolution));
    if (selectedProvider === 'jimeng') {
      props.onProviderSettingsChange({
        ...props.providerSettings,
        jimeng: { ...props.providerSettings.jimeng, videoResolution: safeResolution }
      });
    }
    if (selectedProvider === 'libtv') {
      props.onProviderSettingsChange({
        ...props.providerSettings,
        libtv: { ...props.providerSettings.libtv, resolution: safeResolution }
      });
    }
  }

  function updateAspectRatio(aspectRatio: string) {
    props.updateForm('aspectRatio', aspectRatio);
    if (selectedProvider === 'libtv') {
      props.onProviderSettingsChange({
        ...props.providerSettings,
        libtv: { ...props.providerSettings.libtv, ratio: aspectRatio }
      });
    }
  }

  async function cropImageToSelectedRatio() {
    if (!props.imagePreview || selectedAspectRatio === '跟随输入图片') {
      setCropMessage('当前平台会跟随输入图片比例，不需要裁切。');
      return;
    }

    const [widthText, heightText] = selectedAspectRatio.split(':');
    const targetRatio = Number(widthText) / Number(heightText);
    if (!Number.isFinite(targetRatio) || targetRatio <= 0) {
      setCropMessage('当前比例无法计算，请重新选择视频比例。');
      return;
    }

    setCropMessage('正在按比例裁切参考图...');
    try {
      const image = new Image();
      image.decoding = 'async';
      image.src = props.imagePreview;
      await new Promise<void>((resolve, reject) => {
        image.onload = () => resolve();
        image.onerror = () => reject(new Error('参考图读取失败，请重新选择图片。'));
      });

      const sourceWidth = image.naturalWidth;
      const sourceHeight = image.naturalHeight;
      if (!sourceWidth || !sourceHeight) {
        throw new Error('无法读取参考图尺寸。');
      }

      const sourceRatio = sourceWidth / sourceHeight;
      let cropWidth = sourceWidth;
      let cropHeight = sourceHeight;
      let offsetX = 0;
      let offsetY = 0;
      if (sourceRatio > targetRatio) {
        cropWidth = Math.round(sourceHeight * targetRatio);
        offsetX = Math.round((sourceWidth - cropWidth) / 2);
      } else if (sourceRatio < targetRatio) {
        cropHeight = Math.round(sourceWidth / targetRatio);
        offsetY = Math.round((sourceHeight - cropHeight) / 2);
      }

      if (cropWidth === sourceWidth && cropHeight === sourceHeight) {
        setCropMessage(`原图已经接近 ${selectedAspectRatio}，无需裁切。`);
        return;
      }

      const canvas = document.createElement('canvas');
      canvas.width = cropWidth;
      canvas.height = cropHeight;
      const context = canvas.getContext('2d');
      if (!context) {
        throw new Error('当前浏览器不支持图片裁切。');
      }
      context.drawImage(image, offsetX, offsetY, cropWidth, cropHeight, 0, 0, cropWidth, cropHeight);
      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
      if (!blob) {
        throw new Error('裁切图片生成失败。');
      }

      props.onImageChange(new File([blob], `reference-cropped-${selectedAspectRatio.replace(':', 'x')}.png`, { type: 'image/png' }));
      setCropMessage(`已裁切为 ${selectedAspectRatio}，可以继续生成视频。`);
    } catch (error) {
      setCropMessage(error instanceof Error ? error.message : String(error));
    }
  }

  function applyPromptPreset(preset: VideoPromptPreset) {
    props.updateForm('prompt', preset.prompt.replace('约 4 秒', `约 ${props.form.duration} 秒`));
    props.updateForm('negativePrompt', preset.negativePrompt);
    props.updateForm('action', preset.action);
    props.updateForm('expression', preset.expression);
    props.updateForm('outputMode', preset.outputMode);
  }

  return (
    <form className="panel form-panel" onSubmit={props.onSubmit}>
      <div className="panel-title">
        <div>
          <h2>图片生成驱动视频</h2>
          <p>按顺序上传参考图、选择平台和模型、确认动作模板，然后生成可入库的 4 秒左右视频。</p>
        </div>
      </div>

      <div className="workflow-strip">
        <span>1 上传参考图</span>
        <span>2 选平台和模型</span>
        <span>3 确认动作要求</span>
        <span>4 生成并自动入库</span>
      </div>

      <details className="fold-panel stage-form-section stage-upload-section" open>
        <summary><span>上传人物参考图</span><small>自动完整适配，可缩放拖动</small></summary>
        <div className="nested-content">
          <div className={props.imagePreview ? 'upload-zone has-image' : 'upload-zone'}>
            {props.imagePreview ? <ZoomableImagePreview src={props.imagePreview} alt="上传预览" /> : <span>请选择一张参考图片</span>}
            <label className="upload-image-button">
              {props.imagePreview ? '更换图片' : '选择图片'}
              <input type="file" accept="image/*" onChange={(event) => props.onImageChange(event.target.files?.[0] ?? null)} />
            </label>
          </div>
          <div className="image-crop-tools">
            <div>
              <strong>参考图比例处理</strong>
              <small>
                {selectedAspectRatio === '跟随输入图片'
                  ? '当前平台会跟随输入图片比例。'
                  : `当前选择 ${selectedAspectRatio}，点击后会进行居中自动裁切。`}
              </small>
            </div>
            <button
              className="ghost-button"
              disabled={!props.imagePreview || selectedAspectRatio === '跟随输入图片'}
              onClick={() => void cropImageToSelectedRatio()}
              type="button"
            >
              {selectedAspectRatio === '跟随输入图片' ? '无需裁切' : `自动裁切为 ${selectedAspectRatio}`}
            </button>
            {cropMessage && <p className="notice-text">{cropMessage}</p>}
          </div>
        </div>
      </details>

      <details className="fold-panel stage-form-section stage-model-section" open>
        <summary><span>生成平台、模型与视频尺寸</span><small>{selectedModel.label} · {selectedAspectRatio} · {selectedResolution}</small></summary>
        <div className="nested-content">
      <div className="two-col">
        <label>
          生成平台
          <select value={selectedProvider} onChange={(event) => updateProvider(event.target.value as VideoProviderId)}>
            <option value="jimeng">即梦</option>
            <option value="libtv">LibTV</option>
            <option value="mock">测试模式</option>
          </select>
        </label>
        <label>
          生成模型
          <select value={selectedModelValue} onChange={(event) => updateModel(event.target.value)}>
            {modelOptions.map((option) => (
              <option key={option.value} value={option.value}>{option.label}</option>
            ))}
          </select>
        </label>
      </div>

      <div className="model-status-card">
        <div>
          <span>预计积分消耗</span>
          <strong>{estimatedCost}</strong>
        </div>
        <div>
          <span>模型状态</span>
          <strong>{selectedModel.vip ? 'VIP · ' : ''}{selectedModel.state}</strong>
        </div>
        <div>
          <span>本次输出</span>
          <strong>{props.form.duration} 秒 · {selectedAspectRatio} · {getResolutionLabel(selectedResolution)}</strong>
        </div>
      </div>
      <p className="hint-text">{selectedModel.note}</p>
        </div>
      </details>

      <details className="fold-panel stage-form-section stage-motion-section" open>
        <summary><span>动作、情绪与时长</span><small>{outputModeLabels[props.form.outputMode]} · {props.form.duration} 秒</small></summary>
        <div className="nested-content">
      <div className="field-block">
        <span className="field-title">驱动范围</span>
        <p>先决定这段视频主要服务于面部、身体，还是两者一起驱动。</p>
        <div className="mode-group">
          {(Object.keys(outputModeLabels) as OutputMode[]).map((mode) => (
            <button
              key={mode}
              type="button"
              className={props.form.outputMode === mode ? 'mode active' : 'mode'}
              onClick={() => props.updateForm('outputMode', mode)}
            >
              {outputModeLabels[mode]}
            </button>
          ))}
        </div>
      </div>

      <div className="two-col">
        <label>
          角色名称
          <input value={props.form.characterName ?? ''} onChange={(event) => props.updateForm('characterName', event.target.value)} placeholder="从人物图片自动继承" />
        </label>
        <label>
          状态分类
          <input value={props.form.stateTag ?? ''} onChange={(event) => props.updateForm('stateTag', event.target.value)} placeholder="例如：思考、待机、开心回应" />
        </label>
        <label>
          动作模板
          <select value={props.form.action ?? actionPresetOptions[0]} onChange={(event) => props.updateForm('action', event.target.value)}>
            {props.form.action && !actionPresetOptions.includes(props.form.action) && <option value={props.form.action}>{props.form.action}</option>}
            {actionPresetOptions.map((option) => (
              <option key={option} value={option}>{option}</option>
            ))}
          </select>
        </label>
        <label>
          情绪
          <select value={props.form.expression ?? '中性'} onChange={(event) => props.updateForm('expression', event.target.value)}>
            {props.form.expression && !emotionLabels.includes(props.form.expression) && <option value={props.form.expression}>{props.form.expression}</option>}
            {emotionOptions.map((option) => (
              <option key={option.label} value={option.label}>{option.label}</option>
            ))}
          </select>
        </label>
        <label>
          时长（秒）
          <input type="number" min={selectedModel.duration.min} max={selectedModel.duration.max} value={props.form.duration} onChange={(event) => updateDuration(Number(event.target.value))} />
        </label>
        <label>
          分辨率
          <select value={selectedResolution} onChange={(event) => updateResolution(event.target.value)}>
            {selectedModel.resolutions.map((resolution) => (
              <option key={resolution} value={resolution}>{getResolutionLabel(resolution)}</option>
            ))}
          </select>
        </label>
        <label>
          视频尺寸比例
          <select value={selectedAspectRatio} onChange={(event) => updateAspectRatio(event.target.value)} disabled={selectedProvider === 'jimeng'}>
            {ratioOptions.map((ratio) => <option key={ratio} value={ratio}>{ratio}</option>)}
          </select>
          {selectedProvider === 'jimeng' && <small className="field-help">即梦会根据输入图片自动确定视频比例。</small>}
        </label>
      </div>
        </div>
      </details>

      <details className="fold-panel stage-form-section stage-prompt-section" open>
        <summary><span>提示词预设与画面要求</span><small>200 条分类预设 · 支持爱心常用</small></summary>
        <div className="nested-content">
          <PromptPresetLibrary onApply={applyPromptPreset} managedPresets={props.managedPresets} />
          <div className="button-row prompt-optimize-row">
            <button type="button" className="assist-chip" onClick={() => props.updateForm('prompt', buildOptimizedPrompt(props.form))}>优化当前提示词</button>
          </div>
          <label>
            画面要求（提示词）
            <textarea value={props.form.prompt} onChange={(event) => props.updateForm('prompt', event.target.value)} rows={6} />
          </label>
        </div>
      </details>

      <details className="fold-panel stage-form-section stage-advanced-section">
        <summary>
          <span>高级画面控制</span>
          <small>默认可以先不改</small>
        </summary>
        <label>
          排除内容
          <textarea value={props.form.negativePrompt} onChange={(event) => props.updateForm('negativePrompt', event.target.value)} rows={3} />
        </label>
        <div className="two-col">
          <label>
            镜头
            <input value={props.form.camera} onChange={(event) => props.updateForm('camera', event.target.value)} />
          </label>
          <label>
            画面风格
            <input value={props.form.style} onChange={(event) => props.updateForm('style', event.target.value)} />
          </label>
          <label>
            随机种子（可选）
            <input value={props.form.seed} onChange={(event) => props.updateForm('seed', event.target.value)} placeholder="不填则自动随机" />
          </label>
        </div>
      </details>

      <details className="fold-panel stage-form-section stage-submit-section" open>
        <summary><span>确认并开始生成</span><small>{estimatedCost}</small></summary>
        <div className="nested-content">
          <p className="generation-summary">将使用 {selectedModel.label} 生成 {props.form.duration} 秒、{selectedAspectRatio}、{getResolutionLabel(selectedResolution)} 的视频。</p>
          {props.error && <p className="error-text">{props.error}</p>}
          <button className="primary-button" disabled={props.isSubmitting} type="submit">
            {props.isSubmitting ? '提交中...' : '生成视频并入库'}
          </button>
        </div>
      </details>
    </form>
  );
}

function ManualVideoPanel({ onRefreshSourceVideos }: { onRefreshSourceVideos: () => Promise<void> }) {
  const [videoFile, setVideoFile] = useState<File | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [metadata, setMetadata] = useState<MetadataFormState>(initialMetadata);
  const [filePath, setFilePath] = useState('');
  const [copyToLibrary, setCopyToLibrary] = useState(true);
  const [message, setMessage] = useState('');
  const [isUploading, setIsUploading] = useState(false);

  async function handleUpload() {
    if (!videoFile) {
      setMessage('请先拖拽或选择一个视频文件。');
      return;
    }

    setIsUploading(true);
    setMessage('');
    try {
      await uploadSourceVideo(videoFile, metadataToInput(metadata));
      setVideoFile(null);
      setMetadata(initialMetadata);
      setMessage('视频已上传并登记到源视频素材库。');
      await onRefreshSourceVideos();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : String(error));
    } finally {
      setIsUploading(false);
    }
  }

  async function handleImport() {
    if (!filePath.trim()) {
      setMessage('请填写本地视频路径。');
      return;
    }

    setIsUploading(true);
    setMessage('');
    try {
      await importSourceVideo(filePath, metadataToInput(metadata), copyToLibrary);
      setFilePath('');
      setMessage('本地视频已添加到源视频素材库。');
      await onRefreshSourceVideos();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : String(error));
    } finally {
      setIsUploading(false);
    }
  }

  return (
    <section className="panel form-panel">
      <div className="panel-title">
        <div>
          <h2>现成视频入库与打标</h2>
          <p>拖拽上传视频，或填写本地视频路径，把现成素材加入源视频素材库。</p>
        </div>
      </div>

      <label
        className={isDragging ? 'drop-zone active' : 'drop-zone'}
        onDragEnter={(event) => {
          event.preventDefault();
          setIsDragging(true);
        }}
        onDragOver={(event) => event.preventDefault()}
        onDragLeave={() => setIsDragging(false)}
        onDrop={(event) => {
          event.preventDefault();
          setIsDragging(false);
          setVideoFile(event.dataTransfer.files?.[0] ?? null);
        }}
      >
        <span>{videoFile ? videoFile.name : '拖拽视频到这里，或点击选择视频'}</span>
        <input type="file" accept="video/*" onChange={(event) => setVideoFile(event.target.files?.[0] ?? null)} />
      </label>

      <MetadataForm metadata={metadata} onChange={setMetadata} />

      <div className="button-row">
        <button className="primary-button compact" disabled={isUploading} type="button" onClick={() => void handleUpload()}>
          上传并入库
        </button>
      </div>

      <div className="divider" />

      <label>
        本地视频路径
        <input value={filePath} onChange={(event) => setFilePath(event.target.value)} placeholder="例如：D:\\素材\\正脸眨眼循环.mp4" />
      </label>
      <label className="check-row">
        <input type="checkbox" checked={copyToLibrary} onChange={(event) => setCopyToLibrary(event.target.checked)} />
        复制到项目素材库目录
      </label>
      <div className="button-row">
        <button className="ghost-button" disabled={isUploading} type="button" onClick={() => void handleImport()}>
          从本地路径添加
        </button>
      </div>

      {message && <p className="notice-text">{message}</p>}
    </section>
  );
}

function MetadataForm({ metadata, onChange }: { metadata: MetadataFormState; onChange: (metadata: MetadataFormState) => void }) {
  function update<K extends keyof MetadataFormState>(key: K, value: MetadataFormState[K]) {
    onChange({ ...metadata, [key]: value });
  }

  return (
    <div className="metadata-grid">
      <label>
        角色名称
        <input value={metadata.characterName} onChange={(event) => update('characterName', event.target.value)} placeholder="例如：林晓" />
      </label>
      <label>
        角色归档编号
        <input value={metadata.characterId} onChange={(event) => update('characterId', event.target.value)} placeholder="从人物图片自动继承" />
      </label>
      <label>
        状态分类
        <input value={metadata.stateTag} onChange={(event) => update('stateTag', event.target.value)} placeholder="例如：思考、待机、开心回应" />
      </label>
      <label>
        素材名称
        <input value={metadata.name} onChange={(event) => update('name', event.target.value)} placeholder="例如：正脸眨眼待机" />
      </label>
      <label>
        动作名称
        <input value={metadata.actionName} onChange={(event) => update('actionName', event.target.value)} placeholder="例如：正脸眨眼待机循环" />
      </label>
      <label>
        动作类型
        <select value={metadata.actionCategory} onChange={(event) => update('actionCategory', event.target.value)}>
          <option value="uncategorized">未分类</option>
          {actionCategoryOptions.map((option) => (
            <option key={option.value} value={option.value}>{option.label}</option>
          ))}
        </select>
      </label>
      <label>
        情绪
        <input
          list="emotion-options"
          value={metadata.emotion}
          onChange={(event) => {
            const emotion = event.target.value;
            onChange({
              ...metadata,
              emotion,
              emotionColor: emotionLabels.includes(emotion) ? getEmotionColor(emotion) : metadata.emotionColor
            });
          }}
          placeholder="可选择，也可以输入新情绪"
        />
        <datalist id="emotion-options">
          {emotionOptions.map((option) => (
            <option key={option.label} value={option.label} />
          ))}
        </datalist>
      </label>
      <label>
        情绪颜色
        <span className="color-input-row">
          <input type="color" value={metadata.emotionColor} onChange={(event) => update('emotionColor', event.target.value)} />
          <span className="emotion-badge" style={{ ['--emotion-color' as string]: metadata.emotionColor }}>{metadata.emotion || '中性'}</span>
        </span>
      </label>
      <label>
        强度
        <select value={metadata.intensity} onChange={(event) => update('intensity', event.target.value as MotionIntensity)}>
          {(Object.entries(intensityLabels) as Array<[MotionIntensity, string]>).map(([value, label]) => (
            <option key={value} value={value}>{label}</option>
          ))}
        </select>
      </label>
      <label>
        标签
        <input value={metadata.tags} onChange={(event) => update('tags', event.target.value)} placeholder="用逗号分隔" />
      </label>
      <label>
        用途标签
        <input value={metadata.usageTags} onChange={(event) => update('usageTags', event.target.value)} placeholder="对话中, 开场, 状态融合" />
      </label>
      <div className="chip-field full-span">
        <span>常用情绪</span>
        <div className="chip-row">
          {emotionOptions.map((emotion) => (
            <button
              key={emotion.label}
              type="button"
              onClick={() => {
                onChange({ ...metadata, emotion: emotion.label, emotionColor: emotion.color });
              }}
            >
              <span className="chip-dot" style={{ ['--emotion-color' as string]: emotion.color }} />
              {emotion.label}
            </button>
          ))}
        </div>
      </div>
      <div className="chip-field full-span">
        <span>常用标签</span>
        <div className="chip-row">
          {tagSuggestions.map((tag) => (
            <button key={tag} type="button" onClick={() => update('tags', appendListValue(metadata.tags, tag))}>{tag}</button>
          ))}
        </div>
      </div>
      <div className="chip-field full-span">
        <span>常用用途</span>
        <div className="chip-row">
          {usageSuggestions.map((tag) => (
            <button key={tag} type="button" onClick={() => update('usageTags', appendListValue(metadata.usageTags, tag))}>{tag}</button>
          ))}
        </div>
      </div>
      <label className="check-row">
        <input type="checkbox" checked={metadata.loopable} onChange={(event) => update('loopable', event.target.checked)} />
        首尾可循环
      </label>
      <label className="full-span">
        备注
        <textarea value={metadata.notes} onChange={(event) => update('notes', event.target.value)} rows={2} />
      </label>
    </div>
  );
}

function ProviderConfigPanel({
  settings,
  onChange,
  onSave,
  defaultOpen = false
}: {
  settings: ProviderSettings;
  onChange: (settings: ProviderSettings) => void;
  onSave: (settings: ProviderSettings) => Promise<void>;
  defaultOpen?: boolean;
}) {
  const [message, setMessage] = useState('');

  async function handleSave() {
    await onSave(settings);
    setMessage('已保存。');
  }

  return (
    <section className="panel">
      <details className="fold-panel config-fold" open={defaultOpen}>
        <summary>
          <span>命令行工具（CLI）配置</span>
          <small>这里管理平台路径和账号，配置好后可以折叠</small>
        </summary>
        <ProviderSettingsForm settings={settings} onChange={onChange} />
        <button className="primary-button compact" type="button" onClick={() => void handleSave()}>
          保存命令行工具配置
        </button>
        {message && <p className="notice-text">{message}</p>}
      </details>
    </section>
  );
}

function ProviderSettingsForm({ settings, onChange }: { settings: ProviderSettings; onChange: (settings: ProviderSettings) => void }) {
  const jimengModels = jimengModelOptions.some((option) => option.value === settings.jimeng.modelVersion)
    ? jimengModelOptions
    : [getCustomModelOption(settings.jimeng.modelVersion), ...jimengModelOptions];
  const libTvModels = libtvModelOptions.some((option) => option.value === settings.libtv.modelName)
    ? libtvModelOptions
    : [getCustomModelOption(settings.libtv.modelName), ...libtvModelOptions];
  const libTvImageModels = imageModelOptions.some((option) => option.value === settings.libtv.imageModelName)
    ? imageModelOptions
    : [{ ...imageModelOptions[0], value: settings.libtv.imageModelName, label: settings.libtv.imageModelName, state: '当前配置中的自定义图片模型', note: '参数会按 LibTV schema 自动裁剪。' }, ...imageModelOptions];
  const activeJimengModel = getSelectedModel('jimeng', settings.jimeng.modelVersion);
  const activeLibTvModel = getSelectedModel('libtv', settings.libtv.modelName);
  const activeImageModel = libTvImageModels.find((option) => option.value === settings.libtv.imageModelName) ?? imageModelOptions[0];

  function updateJimeng<K extends keyof ProviderSettings['jimeng']>(key: K, value: ProviderSettings['jimeng'][K]) {
    onChange({ ...settings, jimeng: { ...settings.jimeng, [key]: value } });
  }

  function updateLibTv<K extends keyof ProviderSettings['libtv']>(key: K, value: ProviderSettings['libtv'][K]) {
    onChange({ ...settings, libtv: { ...settings.libtv, [key]: value } });
  }

  function updateLibTvModel(modelName: string) {
    const option = getSelectedModel('libtv', modelName);
    onChange({
      ...settings,
      libtv: {
        ...settings.libtv,
        modelName,
        modeType: option.modeType,
        resolution: normalizeResolutionForModel(settings.libtv.resolution, option),
        duration: clampDuration(settings.libtv.duration, option)
      }
    });
  }

  function updateLibTvImageModel(imageModelName: string) {
    const option = libTvImageModels.find((item) => item.value === imageModelName) ?? imageModelOptions[0];
    onChange({
      ...settings,
      libtv: {
        ...settings.libtv,
        imageModelName,
        imageQuality: option.defaultQuality,
        imageResolution: option.defaultResolution,
        imageRatio: option.defaultRatio,
        imageCount: option.defaultCount
      }
    });
  }

  function updateJimengModel(modelVersion: string) {
    const option = getSelectedModel('jimeng', modelVersion);
    onChange({
      ...settings,
      jimeng: {
        ...settings.jimeng,
        modelVersion,
        videoResolution: normalizeResolutionForModel(settings.jimeng.videoResolution, option),
        duration: clampDuration(settings.jimeng.duration, option)
      }
    });
  }

  return (
    <div className="provider-form">
      <label>
        默认生成平台
        <select value={settings.activeProvider} onChange={(event) => onChange({ ...settings, activeProvider: event.target.value as VideoProviderId })}>
          <option value="jimeng">即梦</option>
          <option value="libtv">LibTV</option>
          <option value="mock">测试模式</option>
        </select>
      </label>

      <div className="config-section">
        <h3>即梦</h3>
        <div className="two-col">
          <label>
            命令行工具路径
            <input value={settings.jimeng.cliPath} onChange={(event) => updateJimeng('cliPath', event.target.value)} />
          </label>
          <label>
            活跃账号
            <select value={settings.jimeng.activeAccountId} onChange={(event) => updateJimeng('activeAccountId', event.target.value)}>
              {settings.jimeng.accounts.map((account) => (
                <option key={account.id} value={account.id}>{account.name}</option>
              ))}
            </select>
          </label>
          <label>
            低消耗模型
            <select value={settings.jimeng.modelVersion} onChange={(event) => updateJimengModel(event.target.value)}>
              {jimengModels.map((option) => (
                <option key={option.value} value={option.value}>{option.label}{option.vip ? ' · VIP' : ''}</option>
              ))}
            </select>
          </label>
          <label>
            视频清晰度
            <select value={settings.jimeng.videoResolution} onChange={(event) => updateJimeng('videoResolution', event.target.value)}>
              {activeJimengModel.resolutions.map((resolution) => (
                <option key={resolution} value={resolution}>{getResolutionLabel(resolution)} · {getResolutionCost(activeJimengModel, resolution)}</option>
              ))}
            </select>
          </label>
        </div>
        {settings.jimeng.accounts.map((account, index) => (
          <div className="account-row" key={account.id}>
            <input
              value={account.name}
              onChange={(event) => {
                const accounts = [...settings.jimeng.accounts];
                accounts[index] = { ...account, name: event.target.value };
                updateJimeng('accounts', accounts);
              }}
            />
            <input
              value={account.configDir ?? ''}
              onChange={(event) => {
                const accounts = [...settings.jimeng.accounts];
                accounts[index] = { ...account, configDir: event.target.value };
                updateJimeng('accounts', accounts);
              }}
              placeholder="可选：账号配置目录"
            />
          </div>
        ))}
      </div>

      <div className="config-section">
        <h3>LibTV</h3>
        <div className="two-col">
          <label>
            命令行工具路径
            <input value={settings.libtv.cliPath} onChange={(event) => updateLibTv('cliPath', event.target.value)} />
          </label>
          <label>
            登录配置目录
            <input value={settings.libtv.configDir ?? ''} onChange={(event) => updateLibTv('configDir', event.target.value)} placeholder="可选：留空使用默认登录状态" />
          </label>
          <label>
            画布编号
            <input value={settings.libtv.projectUuid ?? ''} onChange={(event) => updateLibTv('projectUuid', event.target.value)} placeholder="不填则自动创建" />
          </label>
          <label>
            模型名称
            <select value={settings.libtv.modelName} onChange={(event) => updateLibTvModel(event.target.value)}>
              {libTvModels.map((option) => (
                <option key={option.value} value={option.value}>{option.label}{option.vip ? ' · VIP' : ''}</option>
              ))}
            </select>
          </label>
          <label>
            模式
            <select value={settings.libtv.modeType} onChange={(event) => updateLibTv('modeType', event.target.value)}>
              <option value="singleImage2video">单张图片生成视频</option>
            </select>
          </label>
          <label>
            分辨率
            <select value={settings.libtv.resolution} onChange={(event) => updateLibTv('resolution', event.target.value)}>
              {activeLibTvModel.resolutions.map((resolution) => (
                <option key={resolution} value={resolution}>{getResolutionLabel(resolution)} · {getResolutionCost(activeLibTvModel, resolution)}</option>
              ))}
            </select>
          </label>
          <label>
            时长
            <input type="number" min={activeLibTvModel.duration.min} max={activeLibTvModel.duration.max} value={settings.libtv.duration} onChange={(event) => updateLibTv('duration', clampDuration(Number(event.target.value), activeLibTvModel))} />
          </label>
          <label className="check-row">
            <input type="checkbox" checked={settings.libtv.enableSound} onChange={(event) => updateLibTv('enableSound', event.target.checked)} />
            生成声音
          </label>
          <label>
            人物图片默认模型
            <select value={settings.libtv.imageModelName} onChange={(event) => updateLibTvImageModel(event.target.value)}>
              {libTvImageModels.map((option) => (
                <option key={option.value} value={option.value}>{option.label}</option>
              ))}
            </select>
          </label>
          <label>
            图片质量
            <select value={normalizeImageSetting(settings.libtv.imageQuality, activeImageModel.qualities, activeImageModel.defaultQuality)} onChange={(event) => updateLibTv('imageQuality', event.target.value)}>
              {activeImageModel.qualities.map((option) => (
                <option key={option} value={option}>{option}</option>
              ))}
            </select>
          </label>
          <label>
            图片清晰度
            <select value={normalizeImageSetting(settings.libtv.imageResolution, activeImageModel.resolutions, activeImageModel.defaultResolution)} onChange={(event) => updateLibTv('imageResolution', event.target.value)}>
              {activeImageModel.resolutions.map((option) => (
                <option key={option} value={option}>{option}</option>
              ))}
            </select>
          </label>
          <label>
            图片比例
            <select value={normalizeImageSetting(settings.libtv.imageRatio, activeImageModel.ratios, activeImageModel.defaultRatio)} onChange={(event) => updateLibTv('imageRatio', event.target.value)}>
              {activeImageModel.ratios.map((option) => (
                <option key={option} value={option}>{option}</option>
              ))}
            </select>
          </label>
          <label>
            图片张数
            <select value={normalizeImageCount(settings.libtv.imageCount, activeImageModel.counts, activeImageModel.defaultCount)} onChange={(event) => updateLibTv('imageCount', Number(event.target.value))}>
              {activeImageModel.counts.map((option) => (
                <option key={option} value={option}>{option} 张</option>
              ))}
            </select>
          </label>
        </div>
      </div>
    </div>
  );
}

function ReferenceImagesPage({
  assets,
  providerSettings,
  selectedAsset,
  onAssetSelect,
  onAssetUpdated,
  onAssetDeleted,
  onAssetsCreated,
  onUseForVideo
}: {
  assets: ReferenceImageAsset[];
  providerSettings: ProviderSettings | null;
  selectedAsset?: ReferenceImageAsset;
  onAssetSelect: (assetId: string) => void;
  onAssetUpdated: (asset: ReferenceImageAsset) => void;
  onAssetDeleted: (assetId: string) => void;
  onAssetsCreated: (assets: ReferenceImageAsset[]) => void;
  onUseForVideo: (asset: ReferenceImageAsset) => void;
}) {
  const [activeFilter, setActiveFilter] = useState<ReferenceFilterKey>('all');
  const [search, setSearch] = useState('');
  const [sourceFilter, setSourceFilter] = useState<ReferenceImageSourceType | 'all'>('all');
  const [statusFilter, setStatusFilter] = useState<ReferenceImageStatus | 'all'>('all');

  const filteredAssets = useMemo(
    () =>
      assets.filter((asset) => {
        const sourceMatches = sourceFilter === 'all' || asset.sourceType === sourceFilter;
        const statusMatches = statusFilter === 'all' || asset.status === statusFilter;
        return sourceMatches && statusMatches && matchesReferenceFilter(asset, activeFilter) && matchesReferenceSearch(asset, search);
      }),
    [activeFilter, assets, search, sourceFilter, statusFilter]
  );

  return (
    <section className="source-layout reference-layout">
      <div className="panel source-main">
        <div className="panel-title">
          <div>
            <h2>人物镜头图库</h2>
            <p>先按标签生成人物参考图，再选择一张进入第一阶段视频驱动。</p>
          </div>
        </div>

        <ReferenceGeneratorPanel providerSettings={providerSettings} onAssetsCreated={onAssetsCreated} onUseForVideo={onUseForVideo} />

        <div className="source-tabs">
          {referenceFilterOptions.map((option) => (
            <button
              key={option.key}
              type="button"
              className={activeFilter === option.key ? 'active' : ''}
              onClick={() => setActiveFilter(option.key)}
            >
              <span>{option.label}</span>
              <small>{assets.filter((asset) => matchesReferenceFilter(asset, option.key)).length}</small>
            </button>
          ))}
        </div>

        <div className="toolbar-row">
          <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="搜索年龄、族裔、发型、标签" />
          <select value={sourceFilter} onChange={(event) => setSourceFilter(event.target.value as ReferenceImageSourceType | 'all')}>
            <option value="all">全部来源</option>
            <option value="libtv_generated">LibTV 生成</option>
            <option value="upload">手动上传</option>
            <option value="linked_file">本地导入</option>
          </select>
          <select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value as ReferenceImageStatus | 'all')}>
            <option value="all">全部状态</option>
            {(Object.entries(referenceStatusLabels) as Array<[ReferenceImageStatus, string]>).map(([value, label]) => (
              <option key={value} value={value}>{label}</option>
            ))}
          </select>
        </div>

        {filteredAssets.length ? (
          <div className="asset-grid reference-grid">
            {filteredAssets.map((asset) => (
              <article
                className={selectedAsset?.id === asset.id ? 'asset-card reference-card active' : 'asset-card reference-card'}
                key={asset.id}
              >
                <button className="reference-card-select" onClick={() => onAssetSelect(asset.id)} type="button">
                  <span className="asset-thumb reference-thumb">
                    <img src={absoluteMediaUrl(asset.imageUrl)} alt={asset.name} />
                    <span className="asset-duration">{referenceShotTypeLabels[asset.shotType]}</span>
                  </span>
                  <span className="asset-card-body">
                    <strong>{asset.name}</strong>
                    <small className="asset-character-name">角色：{asset.characterName || asset.name}</small>
                    <small className="asset-meta-line">
                      <span>{asset.ageGroup}</span>
                      <span>{asset.ethnicity}</span>
                      <span>{asset.gender}</span>
                    </small>
                    <span className="tag-list">
                      {[asset.skinTone, asset.hairStyle, ...asset.tags].filter(Boolean).slice(0, 4).map((tag) => (
                        <em key={tag}>{tag}</em>
                      ))}
                    </span>
                    <span className="asset-card-footer">
                      <span>{referenceSourceTypeLabels[asset.sourceType]}</span>
                      <span>{referenceStatusLabels[asset.status]}</span>
                    </span>
                  </span>
                </button>
                <button className="reference-next-button" type="button" onClick={() => onUseForVideo(asset)}>
                  进入第一阶段
                </button>
              </article>
            ))}
          </div>
        ) : (
          <div className="empty-table">还没有符合条件的人物镜头图。可以展开上方生成器创建一张。</div>
        )}
      </div>

      <ReferenceImageInspector asset={selectedAsset} onAssetDeleted={onAssetDeleted} onAssetUpdated={onAssetUpdated} onUseForVideo={onUseForVideo} />
    </section>
  );
}

function ReferenceGeneratorPanel({
  providerSettings,
  onAssetsCreated,
  onUseForVideo
}: {
  providerSettings: ProviderSettings | null;
  onAssetsCreated: (assets: ReferenceImageAsset[]) => void;
  onUseForVideo: (asset: ReferenceImageAsset) => void;
}) {
  const [form, setForm] = useState<ReferenceGenerateState>(() => createInitialReferenceForm(providerSettings));
  const [uploadFile, setUploadFile] = useState<File | null>(null);
  const [importPath, setImportPath] = useState('');
  const [copyToLibrary, setCopyToLibrary] = useState(true);
  const [isGenerating, setIsGenerating] = useState(false);
  const [queue, setQueue] = useState<ReferenceGenerationQueueItem[]>([]);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const selectedModel = getSelectedImageModel(form.modelName);
  const safeQuality = normalizeImageSetting(form.quality, selectedModel.qualities, selectedModel.defaultQuality);
  const safeResolution = normalizeImageSetting(form.resolution, selectedModel.resolutions, selectedModel.defaultResolution);
  const safeRatio = normalizeImageSetting(form.ratio, selectedModel.ratios, selectedModel.defaultRatio);
  const safeCount = normalizeImageCount(form.count, selectedModel.counts, selectedModel.defaultCount);

  useEffect(() => {
    setForm((current) => {
      if (!providerSettings || current.modelName !== initialReferenceForm.modelName) {
        return current;
      }
      return createInitialReferenceForm(providerSettings);
    });
  }, [providerSettings]);

  function updateForm<K extends keyof ReferenceGenerateState>(key: K, value: ReferenceGenerateState[K]) {
    setForm((current) => ({ ...current, [key]: value }));
  }

  function updateModel(modelName: string) {
    const model = getSelectedImageModel(modelName);
    setForm((current) => ({
      ...current,
      modelName,
      quality: model.defaultQuality,
      resolution: model.defaultResolution,
      ratio: model.defaultRatio,
      count: model.defaultCount
    }));
  }

  function applyPreset(preset: (typeof starterReferencePresets)[number]) {
    setForm((current) => ({
      ...current,
      ...preset,
      prompt: ''
    }));
  }

  function addQueueItem(title: string, count = safeCount) {
    const item: ReferenceGenerationQueueItem = {
      id: `rq_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
      title,
      modelName: form.modelName,
      ratio: safeRatio,
      count,
      costHint: selectedModel.costHint,
      status: 'queued',
      message: '等待提交到 LibTV',
      createdAt: new Date().toLocaleTimeString()
    };
    setQueue((current) => [item, ...current].slice(0, 12));
    return item.id;
  }

  function updateQueueItem(id: string, updates: Partial<ReferenceGenerationQueueItem>) {
    setQueue((current) => current.map((item) => (item.id === id ? { ...item, ...updates } : item)));
  }

  async function handleGenerate() {
    const queueId = addQueueItem(form.name || '人物镜头图', safeCount);
    const characterId = form.characterId.trim() || `character_${Date.now().toString(36)}`;
    setIsGenerating(true);
    setError('');
    setMessage('正在调用 LibTV 生成图片...');
    updateQueueItem(queueId, { status: 'running', message: '正在调用 LibTV 生成图片' });
    try {
      const payload = await generateReferenceImages(referenceFormToGenerateRequest({
        ...form,
        characterId,
        quality: safeQuality,
        resolution: safeResolution,
        ratio: safeRatio,
        count: safeCount
      }));
      onAssetsCreated(payload.assets);
      setForm((current) => ({ ...current, characterId }));
      setMessage(`已生成 ${payload.assets.length} 张人物镜头图。${payload.logs.at(-1) ?? ''}`);
      updateQueueItem(queueId, { status: 'completed', message: `已生成 ${payload.assets.length} 张图片` });
    } catch (generateError) {
      const errorMessage = generateError instanceof Error ? generateError.message : String(generateError);
      setError(errorMessage);
      setMessage('');
      updateQueueItem(queueId, { status: 'failed', message: errorMessage });
    } finally {
      setIsGenerating(false);
    }
  }

  async function handleGenerateStarterBatch() {
    if (!window.confirm(`将按 ${starterReferencePresets.length} 个首批预设连续生成图片，会消耗 LibTV 积分。确认继续吗？`)) {
      return;
    }

    setIsGenerating(true);
    setError('');
    setMessage('正在连续生成首批样张...');
    const batchQueueId = addQueueItem('首批样张批量生成', starterReferencePresets.length);
    updateQueueItem(batchQueueId, { status: 'running', message: `正在生成 ${starterReferencePresets.length} 个预设` });
    const created: ReferenceImageAsset[] = [];
    try {
      for (const preset of starterReferencePresets) {
        const presetQueueId = addQueueItem(preset.name, 1);
        updateQueueItem(presetQueueId, { status: 'running', message: '正在生成当前预设' });
        const request = referenceFormToGenerateRequest({
          ...form,
          ...preset,
          characterId: `character_${Date.now().toString(36)}_${created.length}`,
          characterName: preset.name,
          prompt: '',
          quality: safeQuality,
          resolution: safeResolution,
          ratio: safeRatio,
          count: 1
        });
        const payload = await generateReferenceImages(request);
        created.push(...payload.assets);
        onAssetsCreated(payload.assets);
        updateQueueItem(presetQueueId, { status: 'completed', message: `已生成 ${payload.assets.length} 张图片` });
      }
      setMessage(`首批样张已生成 ${created.length} 张。`);
      updateQueueItem(batchQueueId, { status: 'completed', message: `已生成 ${created.length} 张图片` });
    } catch (batchError) {
      const errorMessage = batchError instanceof Error ? batchError.message : String(batchError);
      setError(errorMessage);
      setMessage(created.length ? `已生成 ${created.length} 张，后续预设中断。` : '');
      updateQueueItem(batchQueueId, { status: 'failed', message: errorMessage });
    } finally {
      setIsGenerating(false);
    }
  }

  async function handleUpload(goNext = false) {
    if (!uploadFile) {
      setError('请先选择一张本地图片。');
      return;
    }
    setIsGenerating(true);
    setError('');
    try {
      const asset = await uploadReferenceImage(uploadFile, referenceFormToMetadata(form));
      onAssetsCreated([asset]);
      setUploadFile(null);
      setMessage('图片已上传到人物镜头图库。');
      if (goNext) {
        onUseForVideo(asset);
      }
    } catch (uploadError) {
      setError(uploadError instanceof Error ? uploadError.message : String(uploadError));
    } finally {
      setIsGenerating(false);
    }
  }

  async function handleImport(goNext = false) {
    if (!importPath.trim()) {
      setError('请填写本地图片路径。');
      return;
    }
    setIsGenerating(true);
    setError('');
    try {
      const asset = await importReferenceImage(importPath, referenceFormToMetadata(form), copyToLibrary);
      onAssetsCreated([asset]);
      setImportPath('');
      setMessage('本地图片已加入人物镜头图库。');
      if (goNext) {
        onUseForVideo(asset);
      }
    } catch (importError) {
      setError(importError instanceof Error ? importError.message : String(importError));
    } finally {
      setIsGenerating(false);
    }
  }

  return (
    <details className="fold-panel reference-generator" open>
      <summary>
        <span>生成人物镜头图</span>
        <small>用中文标签组合人物参考照片</small>
      </summary>

      <div className="reference-builder">
        <details className="fold-panel nested-fold" open>
          <summary>
            <span>提示词</span>
            <small>最常用，先写这里</small>
          </summary>
          <div className="nested-content">
            <label>
              生成提示词
              <textarea value={form.prompt || buildReferencePrompt(form)} onChange={(event) => updateForm('prompt', event.target.value)} rows={5} />
            </label>
            <label>
              排除内容
              <textarea value={form.negativePrompt} onChange={(event) => updateForm('negativePrompt', event.target.value)} rows={2} />
            </label>
          </div>
        </details>

        <details className="fold-panel nested-fold" open>
          <summary>
            <span>模型、尺寸与积分</span>
            <small>{form.modelName} · {safeRatio} · {safeCount} 张</small>
          </summary>
          <div className="nested-content">
            <div className="model-status-card reference-cost-card">
              <div>
                <span>模型</span>
                <strong>{selectedModel.label}</strong>
              </div>
              <div>
                <span>尺寸比例与数量</span>
                <strong>{safeRatio} · {safeResolution} · {safeCount} 张</strong>
              </div>
              <div>
                <span>预估积分消耗</span>
                <strong>{selectedModel.costHint}</strong>
              </div>
            </div>

            <div className="two-col">
              <label>
                图片模型
                <select value={form.modelName} onChange={(event) => updateModel(event.target.value)}>
                  {imageModelOptions.map((option) => (
                    <option key={option.value} value={option.value}>{option.label}</option>
                  ))}
                </select>
              </label>
              <label>
                质量
                <select value={safeQuality} onChange={(event) => updateForm('quality', event.target.value)}>
                  {selectedModel.qualities.map((option) => (
                    <option key={option} value={option}>{option}</option>
                  ))}
                </select>
              </label>
              <label>
                清晰度
                <select value={safeResolution} onChange={(event) => updateForm('resolution', event.target.value)}>
                  {selectedModel.resolutions.map((option) => (
                    <option key={option} value={option}>{option}</option>
                  ))}
                </select>
              </label>
              <label>
                尺寸比例
                <select value={safeRatio} onChange={(event) => updateForm('ratio', event.target.value)}>
                  {selectedModel.ratios.map((option) => (
                    <option key={option} value={option}>{option}</option>
                  ))}
                </select>
              </label>
              <label>
                生成数量
                <select value={safeCount} onChange={(event) => updateForm('count', Number(event.target.value))}>
                  {selectedModel.counts.map((option) => (
                    <option key={option} value={option}>{option} 张</option>
                  ))}
                </select>
              </label>
            </div>

            <p className="hint-text">{selectedModel.state}。{selectedModel.note}</p>
          </div>
        </details>

        <details className="fold-panel nested-fold">
          <summary>
            <span>人物分类标签</span>
            <small>年龄、族裔、发型、镜头</small>
          </summary>
          <div className="nested-content">
            <ReferenceMetadataFields
              metadata={form}
              onChange={(metadata) => setForm((current) => ({ ...current, ...metadata }))}
            />
          </div>
        </details>

        <details className="fold-panel nested-fold">
          <summary>
            <span>预设组合</span>
            <small>快速套用常见人物</small>
          </summary>
          <div className="nested-content">
            <div className="prompt-toolbox">
              <div>
                <span className="field-title">首批样张预设</span>
                <p>先套用一个组合看提示词，也可以确认后连续生成一批基础人物参考图。</p>
              </div>
              <div className="chip-row">
                {starterReferencePresets.map((preset) => (
                  <button key={preset.name} type="button" onClick={() => applyPreset(preset)}>{preset.name}</button>
                ))}
              </div>
              <button className="ghost-button" disabled={isGenerating} type="button" onClick={() => void handleGenerateStarterBatch()}>
                生成首批样张
              </button>
            </div>
          </div>
        </details>

        <div className="button-row">
          <button className="primary-button compact" disabled={isGenerating} type="button" onClick={() => void handleGenerate()}>
            {isGenerating ? '生成中...' : '生成并保存图片'}
          </button>
        </div>

        <details className="fold-panel nested-fold" open>
          <summary>
            <span>生成队列与状态</span>
            <small>{queue.length ? `${queue.length} 条记录` : '暂无生成任务'}</small>
          </summary>
          <div className="nested-content">
            <ReferenceGenerationQueue queue={queue} />
          </div>
        </details>

        <details className="fold-panel nested-fold">
          <summary>
            <span>手动添加图片</span>
            <small>上传或导入已有模特图，也可以直接进入视频生成</small>
          </summary>
          <div className="nested-content">
            <div className="two-col">
              <label>
                上传图片
                <input type="file" accept="image/*" onChange={(event) => setUploadFile(event.target.files?.[0] ?? null)} />
              </label>
              <label>
                本地图片路径
                <input value={importPath} onChange={(event) => setImportPath(event.target.value)} placeholder="例如 D:\\素材\\人物.png" />
              </label>
              <label className="check-row">
                <input type="checkbox" checked={copyToLibrary} onChange={(event) => setCopyToLibrary(event.target.checked)} />
                复制到图库目录
              </label>
            </div>
            <div className="button-row">
              <button className="ghost-button" disabled={isGenerating} type="button" onClick={() => void handleUpload(false)}>上传到图库</button>
              <button className="ghost-button" disabled={isGenerating} type="button" onClick={() => void handleUpload(true)}>上传并进入视频生成</button>
              <button className="ghost-button" disabled={isGenerating} type="button" onClick={() => void handleImport(false)}>导入路径</button>
              <button className="ghost-button" disabled={isGenerating} type="button" onClick={() => void handleImport(true)}>导入并进入视频生成</button>
            </div>
          </div>
        </details>

        {message && <p className="notice-text">{message}</p>}
        {error && <p className="error-text">{error}</p>}
      </div>
    </details>
  );
}

function ReferenceGenerationQueue({ queue }: { queue: ReferenceGenerationQueueItem[] }) {
  if (!queue.length) {
    return <p className="empty-state">还没有图片生成任务。点击“生成并保存图片”后会在这里显示状态。</p>;
  }

  return (
    <div className="generation-queue">
      {queue.map((item) => (
        <div key={item.id} className={`queue-row ${item.status}`}>
          <span className="stage-dot" />
          <div>
            <strong>{item.title}</strong>
            <small>{item.modelName} · {item.ratio} · {item.count} 张 · {item.costHint}</small>
            <p>{item.message}</p>
          </div>
          <em>{referenceQueueStatusLabels[item.status]}</em>
        </div>
      ))}
    </div>
  );
}

function ReferenceMetadataFields({
  metadata,
  onChange
}: {
  metadata: ReferenceImageFormState;
  onChange: (metadata: ReferenceImageFormState) => void;
}) {
  function update<K extends keyof ReferenceImageFormState>(key: K, value: ReferenceImageFormState[K]) {
    onChange({ ...metadata, [key]: value });
  }

  return (
    <div className="metadata-grid reference-metadata-grid">
      <label>
        角色名称
        <input value={metadata.characterName} onChange={(event) => update('characterName', event.target.value)} placeholder="例如：林晓" />
      </label>
      <label>
        角色归档编号
        <input value={metadata.characterId} onChange={(event) => update('characterId', event.target.value)} placeholder="留空时自动使用图片编号" />
      </label>
      <label>
        图片名称
        <input value={metadata.name} onChange={(event) => update('name', event.target.value)} />
      </label>
      <label>
        镜头类型
        <select value={metadata.shotType} onChange={(event) => update('shotType', event.target.value as ReferenceImageShotType)}>
          {(Object.entries(referenceShotTypeLabels) as Array<[ReferenceImageShotType, string]>).map(([value, label]) => (
            <option key={value} value={value}>{label}</option>
          ))}
        </select>
      </label>
      <OptionSelect label="年龄" value={metadata.ageGroup} options={ageGroupOptions} onChange={(value) => update('ageGroup', value)} />
      <OptionSelect label="性别呈现" value={metadata.gender} options={genderOptions} onChange={(value) => update('gender', value)} />
      <OptionSelect label="族裔 / 外貌特征" value={metadata.ethnicity} options={ethnicityOptions} onChange={(value) => update('ethnicity', value)} />
      <OptionSelect label="肤色" value={metadata.skinTone} options={skinToneOptions} onChange={(value) => update('skinTone', value)} />
      <OptionSelect label="发型" value={metadata.hairStyle} options={hairStyleOptions} onChange={(value) => update('hairStyle', value)} />
      <OptionSelect label="发色" value={metadata.hairColor} options={hairColorOptions} onChange={(value) => update('hairColor', value)} />
      <OptionSelect label="脸型" value={metadata.faceShape} options={faceShapeOptions} onChange={(value) => update('faceShape', value)} />
      <OptionSelect label="体型" value={metadata.bodyType} options={bodyTypeOptions} onChange={(value) => update('bodyType', value)} />
      <OptionSelect label="画面风格" value={metadata.style} options={referenceStyleOptions} onChange={(value) => update('style', value)} />
      <OptionSelect label="镜头" value={metadata.camera} options={cameraOptions} onChange={(value) => update('camera', value)} />
      <OptionSelect label="光照" value={metadata.lighting} options={lightingOptions} onChange={(value) => update('lighting', value)} />
      <OptionSelect label="服装" value={metadata.clothing} options={clothingOptions} onChange={(value) => update('clothing', value)} />
      <OptionSelect label="背景" value={metadata.background} options={backgroundOptions} onChange={(value) => update('background', value)} />
      <label>
        状态
        <select value={metadata.status} onChange={(event) => update('status', event.target.value as ReferenceImageStatus)}>
          {(Object.entries(referenceStatusLabels) as Array<[ReferenceImageStatus, string]>).map(([value, label]) => (
            <option key={value} value={value}>{label}</option>
          ))}
        </select>
      </label>
      <div className="chip-field full-span">
        <span>标签</span>
        <input value={metadata.tags} onChange={(event) => update('tags', event.target.value)} />
        <div className="chip-row">
          {referenceTagSuggestions.map((tag) => (
            <button key={tag} type="button" onClick={() => update('tags', appendListValue(metadata.tags, tag))}>{tag}</button>
          ))}
        </div>
      </div>
      <label className="full-span">
        用途标签
        <input value={metadata.usageTags} onChange={(event) => update('usageTags', event.target.value)} />
      </label>
      <label className="full-span">
        备注
        <textarea value={metadata.notes} onChange={(event) => update('notes', event.target.value)} rows={2} />
      </label>
    </div>
  );
}

function OptionSelect({ label, value, options, onChange }: { label: string; value: string; options: string[]; onChange: (value: string) => void }) {
  return (
    <label>
      {label}
      <select value={value} onChange={(event) => onChange(event.target.value)}>
        {value && !options.includes(value) && <option value={value}>{value}</option>}
        {options.map((option) => (
          <option key={option} value={option}>{option}</option>
        ))}
      </select>
    </label>
  );
}

function ReferenceImageInspector({
  asset,
  onAssetDeleted,
  onAssetUpdated,
  onUseForVideo
}: {
  asset?: ReferenceImageAsset;
  onAssetDeleted: (assetId: string) => void;
  onAssetUpdated: (asset: ReferenceImageAsset) => void;
  onUseForVideo: (asset: ReferenceImageAsset) => void;
}) {
  const [metadata, setMetadata] = useState<ReferenceImageFormState>(initialReferenceForm);
  const [message, setMessage] = useState('');

  useEffect(() => {
    if (asset) {
      setMetadata(referenceAssetToForm(asset));
      setMessage('');
    }
  }, [asset]);

  if (!asset) {
    return (
      <section className="panel inspector">
        <p className="empty-state">选择一张人物镜头图查看详情。</p>
      </section>
    );
  }

  const currentAsset = asset;

  async function handleSave() {
    const updated = await updateReferenceImage(currentAsset.id, referenceFormToMetadata(metadata));
    onAssetUpdated(updated);
    setMessage('图片标签已保存。');
  }

  async function handleOpenFolder() {
    await openReferenceImageFolder(currentAsset.id);
  }

  async function handleDelete() {
    if (!window.confirm(`确认删除“${currentAsset.name}”吗？图库副本会被移除，原始本地图片不会被删除。`)) {
      return;
    }

    await deleteReferenceImage(currentAsset.id);
    onAssetDeleted(currentAsset.id);
  }

  return (
    <section className="panel inspector">
      <div className="panel-title">
        <div>
          <h2>图片详情</h2>
          <p>选择合适的人物图后，可以直接进入第一阶段生成视频。</p>
        </div>
      </div>
      <img className="asset-video reference-preview" src={absoluteMediaUrl(currentAsset.imageUrl)} alt={currentAsset.name} />

      <div className="asset-summary-grid">
        <div>
          <span>来源</span>
          <strong>{referenceSourceTypeLabels[currentAsset.sourceType]}</strong>
        </div>
        <div>
          <span>镜头</span>
          <strong>{referenceShotTypeLabels[currentAsset.shotType]}</strong>
        </div>
        <div>
          <span>人物</span>
          <strong>{currentAsset.ageGroup} · {currentAsset.ethnicity} · {currentAsset.gender}</strong>
        </div>
        <div>
          <span>状态</span>
          <strong>{referenceStatusLabels[currentAsset.status]}</strong>
        </div>
      </div>

      <div className="button-row">
        <button className="primary-button compact" type="button" onClick={() => onUseForVideo(currentAsset)}>
          用于视频生成
        </button>
        <button className="ghost-button" type="button" onClick={() => void handleOpenFolder()}>
          在资源管理器中显示
        </button>
        <button className="danger-button" type="button" onClick={() => void handleDelete()}>
          删除图片
        </button>
      </div>

      <details className="fold-panel metadata-fold" open>
        <summary>
          <span>人物标签</span>
          <small>会跟随图片保存</small>
        </summary>
        <ReferenceMetadataFields metadata={metadata} onChange={setMetadata} />
      </details>

      <button className="primary-button compact" type="button" onClick={() => void handleSave()}>
        保存标签
      </button>

      <details className="fold-panel path-fold">
        <summary>
          <span>文件与提示词</span>
          <small>本地路径和生成记录</small>
        </summary>
        <div className="path-box">{currentAsset.imagePath}</div>
        {currentAsset.originalPath && <div className="path-box">原始来源：{currentAsset.originalPath}</div>}
        {currentAsset.prompt && <div className="prompt-box">提示词：{currentAsset.prompt}</div>}
        {currentAsset.negativePrompt && <div className="prompt-box">排除内容：{currentAsset.negativePrompt}</div>}
      </details>
      {message && <p className="notice-text">{message}</p>}
    </section>
  );
}

function SourceVideosPage({
  assets,
  conversionJobs,
  selectedAsset,
  onAssetSelect,
  onAssetUpdated,
  onConversionsCreated,
  onOpenConversion,
  onOpenConversionQueue,
  onOpenStage1
}: {
  assets: SourceVideoAsset[];
  conversionJobs: ConversionJob[];
  selectedAsset?: SourceVideoAsset;
  onAssetSelect: (assetId: string) => void;
  onAssetUpdated: (asset: SourceVideoAsset) => void;
  onConversionsCreated: (jobs: ConversionJob[]) => void;
  onOpenConversion: (asset: SourceVideoAsset) => void;
  onOpenConversionQueue: () => void;
  onOpenStage1: () => void;
}) {
  const [activeFilter, setActiveFilter] = useState<SourceFilterKey>('all');
  const [search, setSearch] = useState('');
  const [sourceFilter, setSourceFilter] = useState<SourceVideoSourceType | 'all'>('all');
  const [statusFilter, setStatusFilter] = useState<SourceVideoStatus | 'all'>('all');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [batchMessage, setBatchMessage] = useState('');
  const [isQueueing, setIsQueueing] = useState(false);

  const filteredAssets = useMemo(
    () =>
      assets.filter((asset) => {
        const sourceMatches = sourceFilter === 'all' || asset.sourceType === sourceFilter;
        const statusMatches = statusFilter === 'all' || asset.status === statusFilter;
        return sourceMatches && statusMatches && matchesSourceFilter(asset, activeFilter) && matchesSearch(asset, search);
      }),
    [activeFilter, assets, search, sourceFilter, statusFilter]
  );

  const activeConversionSourceIds = useMemo(
    () => new Set(
      conversionJobs
        .filter((job) => ['queued', 'preparing', 'running_ue'].includes(job.status))
        .map((job) => job.sourceVideoId)
    ),
    [conversionJobs]
  );
  const selectedAssets = assets.filter((asset) => selectedIds.includes(asset.id));
  const selectableFilteredAssets = filteredAssets.filter((asset) => !activeConversionSourceIds.has(asset.id));
  const allFilteredSelected = selectableFilteredAssets.length > 0
    && selectableFilteredAssets.every((asset) => selectedIds.includes(asset.id));

  function playPreview(event: React.MouseEvent<HTMLButtonElement>) {
    const video = event.currentTarget.querySelector('video');
    void video?.play().catch(() => undefined);
  }

  function pausePreview(event: React.MouseEvent<HTMLButtonElement>) {
    const video = event.currentTarget.querySelector('video');
    if (video) {
      video.pause();
      video.currentTime = 0;
    }
  }

  function toggleSelected(assetId: string) {
    setSelectedIds((current) => current.includes(assetId)
      ? current.filter((id) => id !== assetId)
      : [...current, assetId]);
  }

  function toggleAllFiltered() {
    const filteredIds = selectableFilteredAssets.map((asset) => asset.id);
    setSelectedIds((current) => allFilteredSelected
      ? current.filter((id) => !filteredIds.includes(id))
      : Array.from(new Set([...current, ...filteredIds])));
  }

  async function addToConversionQueue(queueAssets: SourceVideoAsset[]) {
    const pendingAssets = queueAssets.filter((asset) => !activeConversionSourceIds.has(asset.id));
    if (!pendingAssets.length) {
      setBatchMessage('所选视频已经在转换队列中。');
      return;
    }

    setIsQueueing(true);
    setBatchMessage('');
    const createdJobs: ConversionJob[] = [];
    try {
      for (const asset of pendingAssets) {
        const job = await createConversion({
          sourceVideoId: asset.id,
          mode: conversionModeFromAsset(asset),
          bodyHeight: 170,
          enableFootLocking: true
        });
        createdJobs.push(job);
      }
      onConversionsCreated(createdJobs);
      setSelectedIds((current) => current.filter((id) => !pendingAssets.some((asset) => asset.id === id)));
      setBatchMessage(`已将 ${createdJobs.length} 条视频加入骨骼转换队列，任务会逐个执行。`);
    } catch (error) {
      if (createdJobs.length) {
        onConversionsCreated(createdJobs);
      }
      setBatchMessage(`已加入 ${createdJobs.length} 条，后续任务创建失败：${error instanceof Error ? error.message : String(error)}`);
    } finally {
      setIsQueueing(false);
    }
  }

  return (
    <section className="source-layout">
      <div className="panel source-main">
        <div className="panel-title">
          <div>
            <h2>源视频素材库</h2>
            <p>源视频素材就是还没有送去转换动作的视频原料，可以按面部、身体、待机循环来浏览。</p>
          </div>
          <button type="button" className="primary-button compact" onClick={onOpenStage1}>
            添加素材
          </button>
        </div>

        <div className="source-tabs">
          {sourceFilterOptions.map((option) => (
            <button
              key={option.key}
              type="button"
              className={activeFilter === option.key ? 'active' : ''}
              onClick={() => setActiveFilter(option.key)}
            >
              <span>{option.label}</span>
              <small>{assets.filter((asset) => matchesSourceFilter(asset, option.key)).length}</small>
            </button>
          ))}
        </div>

        <div className="toolbar-row">
          <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="搜索动作名、标签、情绪" />
          <select value={sourceFilter} onChange={(event) => setSourceFilter(event.target.value as SourceVideoSourceType | 'all')}>
            <option value="all">全部来源</option>
            <option value="ai_generated">平台生成</option>
            <option value="upload">拖拽上传</option>
            <option value="linked_file">本地导入</option>
          </select>
          <select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value as SourceVideoStatus | 'all')}>
            <option value="all">全部状态</option>
            {(Object.entries(sourceStatusLabels) as Array<[SourceVideoStatus, string]>).map(([value, label]) => (
              <option key={value} value={value}>{label}</option>
            ))}
          </select>
        </div>

        <div className="batch-conversion-bar">
          <label>
            <input
              checked={allFilteredSelected}
              disabled={!selectableFilteredAssets.length || isQueueing}
              onChange={toggleAllFiltered}
              type="checkbox"
            />
            <span>全选当前结果</span>
          </label>
          <strong>已选择 {selectedAssets.length} 条</strong>
          <button
            className="primary-button compact"
            disabled={!selectedAssets.length || isQueueing}
            onClick={() => void addToConversionQueue(selectedAssets)}
            type="button"
          >
            {isQueueing ? '正在加入' : '批量加入骨骼转换'}
          </button>
          <button className="ghost-button" disabled={!selectedAssets.length || isQueueing} onClick={() => setSelectedIds([])} type="button">
            清除选择
          </button>
          <button className="ghost-button" onClick={onOpenConversionQueue} type="button">
            查看转换队列
          </button>
        </div>
        {batchMessage && <p className="notice-text batch-notice">{batchMessage}</p>}

        {filteredAssets.length ? (
          <div className="asset-grid">
            {filteredAssets.map((asset) => {
              const hasActiveConversion = activeConversionSourceIds.has(asset.id);
              const isSelected = selectedIds.includes(asset.id);
              return (
                <article className={selectedAsset?.id === asset.id ? 'asset-card active' : 'asset-card'} key={asset.id}>
                  <button
                    className="asset-card-select"
                    onClick={() => onAssetSelect(asset.id)}
                    onMouseEnter={playPreview}
                    onMouseLeave={pausePreview}
                    type="button"
                  >
                    <span className="asset-thumb">
                      <video
                        src={absoluteMediaUrl(asset.videoUrl)}
                        muted
                        loop
                        playsInline
                        preload="metadata"
                      />
                      <span className="asset-duration">{formatDuration(asset.metadata?.duration)}</span>
                    </span>
                    <span className="asset-card-body">
                      <strong>{displayName(asset.name)}</strong>
                      <small className="asset-meta-line">
                        <span>{asset.characterName || '未归类角色'}</span>
                        <span>{asset.stateTag || '未分类状态'}</span>
                        <span>{getActionCategoryLabel(asset.actionCategory)}</span>
                        <span className="emotion-badge compact" style={{ ['--emotion-color' as string]: asset.emotionColor ?? getEmotionColor(asset.emotion ? displayTag(asset.emotion) : '中性') }}>
                          {asset.emotion ? displayTag(asset.emotion) : '未填情绪'}
                        </span>
                        <span>{intensityLabels[asset.intensity]}</span>
                      </small>
                      <span className="tag-list">
                        {(asset.tags.length ? asset.tags : [sourceTypeLabels[asset.sourceType]]).slice(0, 4).map((tag) => (
                          <em key={tag}>{displayTag(tag)}</em>
                        ))}
                      </span>
                      <span className="asset-card-footer">
                        <span>{getProviderLabel(asset.provider)}</span>
                        <span>{sourceStatusLabels[asset.status]}</span>
                      </span>
                    </span>
                  </button>
                  <div className="asset-card-actions">
                    <label>
                      <input
                        checked={isSelected}
                        disabled={hasActiveConversion || isQueueing}
                        onChange={() => toggleSelected(asset.id)}
                        type="checkbox"
                      />
                      <span>{hasActiveConversion ? '已在队列' : '选择'}</span>
                    </label>
                    <button
                      disabled={hasActiveConversion || isQueueing}
                      onClick={() => void addToConversionQueue([asset])}
                      type="button"
                    >
                      {hasActiveConversion ? '正在转换' : '加入骨骼转换'}
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        ) : (
          <div className="empty-table">还没有符合条件的源视频素材。可以去“第一阶段视频驱动”生成或上传一个视频。</div>
        )}
      </div>

      <AssetInspector asset={selectedAsset} onAssetUpdated={onAssetUpdated} onOpenConversion={onOpenConversion} />
    </section>
  );
}

function AssetInspector({
  asset,
  onAssetUpdated,
  onOpenConversion
}: {
  asset?: SourceVideoAsset;
  onAssetUpdated: (asset: SourceVideoAsset) => void;
  onOpenConversion: (asset: SourceVideoAsset) => void;
}) {
  const [metadata, setMetadata] = useState<MetadataFormState>(initialMetadata);
  const [message, setMessage] = useState('');

  useEffect(() => {
    if (asset) {
      setMetadata(assetToMetadata(asset));
      setMessage('');
    }
  }, [asset]);

  if (!asset) {
    return (
      <section className="panel inspector">
        <p className="empty-state">选择一个素材查看详情。</p>
      </section>
    );
  }

  const currentAsset = asset;

  async function handleSave() {
    const updated = await updateSourceVideo(currentAsset.id, metadataToInput(metadata));
    onAssetUpdated(updated);
    setMessage('素材标签已保存。');
  }

  async function handleOpenFolder() {
    await openSourceVideoFolder(currentAsset.id);
  }

  return (
    <section className="panel inspector">
      <div className="panel-title">
        <div>
          <h2>素材详情</h2>
          <p>打标会影响后续筛选、批量转换和智能动作选择。</p>
        </div>
      </div>
      <video className="asset-video" src={absoluteMediaUrl(currentAsset.videoUrl)} controls />

      <div className="asset-summary-grid">
        <div>
          <span>来源</span>
          <strong>{sourceTypeLabels[currentAsset.sourceType]}</strong>
        </div>
        <div>
          <span>平台</span>
          <strong>{getProviderLabel(currentAsset.provider)}</strong>
        </div>
        <div>
          <span>状态</span>
          <strong>{sourceStatusLabels[currentAsset.status]}</strong>
        </div>
        <div>
          <span>视频信息</span>
          <strong>{formatDuration(currentAsset.metadata?.duration)}</strong>
          <small>{formatVideoMeta(currentAsset)}</small>
        </div>
      </div>

      <details className="fold-panel metadata-fold" open>
        <summary>
          <span>打标信息</span>
          <small>用于后续筛选和批量转换</small>
        </summary>
        <MetadataForm metadata={metadata} onChange={setMetadata} />
      </details>

      <div className="button-row">
        <button className="primary-button compact" type="button" onClick={() => void handleSave()}>
          保存打标
        </button>
        <button className="next-stage-button" type="button" onClick={() => onOpenConversion(currentAsset)}>
          进入下一阶段
        </button>
        <button className="ghost-button" type="button" onClick={() => void handleOpenFolder()}>
          在资源管理器中显示
        </button>
      </div>

      <details className="fold-panel path-fold">
        <summary>
          <span>文件与来源信息</span>
          <small>本地路径、生成任务和提示词</small>
        </summary>
        <div className="path-box">{currentAsset.videoPath}</div>
        {currentAsset.originalPath && <div className="path-box">原始来源：{currentAsset.originalPath}</div>}
        {currentAsset.generationJobId && <div className="path-box">生成任务：{currentAsset.generationJobId}</div>}
        {currentAsset.prompt && <div className="prompt-box">提示词：{currentAsset.prompt}</div>}
      </details>
      {message && <p className="notice-text">{message}</p>}
    </section>
  );
}

function conversionModeFromAsset(asset?: SourceVideoAsset): ConversionMode {
  if (!asset) {
    return 'face';
  }
  if (asset.actionCategory === 'body') {
    return 'body';
  }
  if (asset.actionCategory === 'face_body') {
    return 'face_and_body';
  }
  return 'face';
}

function ConversionQueuePage({
  activeJob,
  assets,
  capabilities,
  jobs,
  selectedSourceId,
  onJobCreated,
  onJobSelect,
  onSourceSelect
}: {
  activeJob?: ConversionJob;
  assets: SourceVideoAsset[];
  capabilities: ConversionCapabilitiesResponse | null;
  jobs: ConversionJob[];
  selectedSourceId: string;
  onJobCreated: (job: ConversionJob) => void;
  onJobSelect: (jobId: string) => void;
  onSourceSelect: (assetId: string) => void;
}) {
  const selectedSource = assets.find((asset) => asset.id === selectedSourceId) ?? assets[0];
  const [form, setForm] = useState<CreateConversionRequest>({
    sourceVideoId: selectedSourceId,
    mode: conversionModeFromAsset(selectedSource),
    faceMotionMode: 'face_only',
    actionName: selectedSource?.actionName || selectedSource?.name || '',
    actionEnglishName: defaultEnglishActionName(selectedSource?.actionName || selectedSource?.name || ''),
    actionDescription: selectedSource?.notes || '用于 MetaHuman 骨骼驱动的动作资产。',
    bodyHeight: 170,
    enableFootLocking: true
  });
  const [message, setMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!selectedSource) {
      return;
    }
    setForm((current) => ({
      ...current,
      sourceVideoId: selectedSource.id,
      mode: conversionModeFromAsset(selectedSource),
      actionName: selectedSource.actionName || selectedSource.name,
      actionEnglishName: defaultEnglishActionName(selectedSource.actionName || selectedSource.name),
      actionDescription: selectedSource.notes || '用于 MetaHuman 骨骼驱动的动作资产。'
    }));
  }, [selectedSource?.id]);

  useEffect(() => {
    if (!capabilities) {
      return;
    }
    setForm((current) => ({
      ...current,
      ueEditorPath: current.ueEditorPath || capabilities.defaults.ueEditorPath,
      ueProjectPath: current.ueProjectPath || capabilities.defaults.ueProjectPath,
      targetFolder: current.targetFolder || capabilities.defaults.targetFolder,
      faceSkeletonPath: current.faceSkeletonPath || capabilities.defaults.faceSkeletonPath,
      bodySkeletalMeshPath: current.bodySkeletalMeshPath || capabilities.defaults.bodySkeletalMeshPath
    }));
  }, [capabilities]);

  async function handleCreate() {
    if (!form.sourceVideoId) {
      setMessage('请先选择一条源视频素材。');
      return;
    }
    setSubmitting(true);
    setMessage('');
    try {
      const job = await createConversion(form);
      onJobCreated(job);
      setMessage('转换任务已创建，任务会按顺序执行。');
    } catch (error) {
      setMessage(error instanceof Error ? error.message : String(error));
    } finally {
      setSubmitting(false);
    }
  }

  async function handleRetry(jobId: string) {
    setSubmitting(true);
    setMessage('');
    try {
      const job = await retryConversion(jobId);
      onJobCreated(job);
      setMessage('已创建新的重试任务。');
    } catch (error) {
      setMessage(error instanceof Error ? error.message : String(error));
    } finally {
      setSubmitting(false);
    }
  }

  const bodyCapability = capabilities?.capabilities.find((item) => item.key === 'body');
  const outputRows = activeJob
    ? [
        { label: 'MetaHuman 解算记录', value: activeJob.outputs.performanceAssetPath },
        { label: '面部骨骼动画序列', value: activeJob.outputs.faceAnimationAssetPath },
        { label: '身体骨骼网格资产', value: activeJob.outputs.bodySkeletalMeshAssetPath },
        { label: '身体骨骼结构资产', value: activeJob.outputs.bodySkeletonAssetPath },
        { label: '身体骨骼动画序列', value: activeJob.outputs.bodyAnimationAssetPath },
        { label: '面部 FBX 交换文件', value: activeJob.outputs.faceFbxPath },
        { label: '身体 FBX 交换文件', value: activeJob.outputs.bodyFbxPath }
      ].filter((item): item is { label: string; value: string } => Boolean(item.value))
    : [];

  return (
    <section className="conversion-page">
      <section className="panel conversion-builder">
        <div className="panel-title conversion-title">
          <div>
            <h2>UE 5.8 骨骼动画转换</h2>
            <p>把源视频交给 MetaHuman 动作分析，生成 UE 内可直接使用的骨骼动画和 FBX 交换文件。</p>
          </div>
          <span className="conversion-count">{jobs.length} 个任务</span>
        </div>

        <div className="capability-strip">
          {capabilities?.capabilities.map((capability) => (
            <div className={capability.available ? 'capability-item available' : 'capability-item pending'} key={capability.key}>
              <span className="stage-dot" />
              <div>
                <strong>{capability.label}</strong>
                <small>{capability.detail}</small>
              </div>
            </div>
          )) ?? <p className="empty-state">正在读取 UE 5.8 环境。</p>}
        </div>

        <details className="fold-panel conversion-fold" open>
          <summary>
            <span>创建转换任务</span>
            <small>选择视频、转换范围和身体参数</small>
          </summary>
          <div className="conversion-create-grid">
            <div className="conversion-source-preview">
              {selectedSource ? (
                <video className="asset-video" src={absoluteMediaUrl(selectedSource.videoUrl)} controls preload="metadata" />
              ) : (
                <div className="empty-table">素材库中还没有可以转换的视频。</div>
              )}
              <label>
                <span>源视频素材</span>
                <select
                  value={form.sourceVideoId}
                  onChange={(event) => onSourceSelect(event.target.value)}
                >
                  {assets.map((asset) => (
                    <option key={asset.id} value={asset.id}>{displayName(asset.name)} · {getActionCategoryLabel(asset.actionCategory)}</option>
                  ))}
                </select>
                <small>从素材详情进入时会自动选中当前视频。</small>
              </label>
            </div>

            <div className="conversion-controls">
              <fieldset>
                <legend>转换范围</legend>
                <div className="mode-group conversion-modes">
                  {(Object.entries(conversionModeLabels) as Array<[ConversionMode, string]>).map(([value, label]) => (
                    <button
                      className={form.mode === value ? 'active' : ''}
                      key={value}
                      type="button"
                      onClick={() => setForm((current) => ({ ...current, mode: value }))}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                <small>面部与身体是两套解算结果；选择“面部 + 身体”会分别导出两份骨骼动画。</small>
              </fieldset>

              {form.mode !== 'body' && (
                <fieldset className="face-motion-settings">
                  <legend>面部与头颈融合方式</legend>
                  <div className="face-motion-mode-list">
                    {faceMotionModeOptions.map((option) => (
                      <label className={form.faceMotionMode === option.value ? 'active' : ''} key={option.value}>
                        <input
                          checked={form.faceMotionMode === option.value}
                          name="faceMotionMode"
                          onChange={() => setForm((current) => ({ ...current, faceMotionMode: option.value }))}
                          type="radio"
                        />
                        <span>
                          <strong>{option.label}</strong>
                          <small>{option.description}</small>
                        </span>
                      </label>
                    ))}
                  </div>
                  <small>仅面部模式使用 UE 的“关闭头部运动”导出能力，不会改动模型原有的蒙皮权重。</small>
                </fieldset>
              )}

              {form.mode !== 'face' && (
                <div className="body-settings">
                  <label>
                    <span>人物身高（厘米）</span>
                    <input
                      max={220}
                      min={120}
                      type="number"
                      value={form.bodyHeight ?? 170}
                      onChange={(event) => setForm((current) => ({ ...current, bodyHeight: Number(event.target.value) }))}
                    />
                    <small>用于帮助身体跟踪器判断人体比例。</small>
                  </label>
                  <label className="check-row compact-check">
                    <input
                      checked={form.enableFootLocking !== false}
                      onChange={(event) => setForm((current) => ({ ...current, enableFootLocking: event.target.checked }))}
                      type="checkbox"
                    />
                    <span>减少脚底滑动</span>
                  </label>
                  {bodyCapability && !bodyCapability.available && (
                    <p className="warning-text">
                      {bodyCapability.detail}
                      <a href="https://www.fab.com/listings/4095b8e0-3eff-44f1-acb4-cb40b99228b9" rel="noreferrer" target="_blank">查看并安装官方身体动作捕捉插件</a>
                    </p>
                  )}
                </div>
              )}

              <div className="conversion-naming-fields">
                <label>
                  <span>中文动作名</span>
                  <input
                    value={form.actionName ?? ''}
                    onChange={(event) => setForm((current) => ({ ...current, actionName: event.target.value }))}
                    placeholder="例如：自然蹲起"
                  />
                  <small>会用于动作资产名称和导出的文件名。</small>
                </label>
                <label>
                  <span>英文动作名</span>
                  <input
                    value={form.actionEnglishName ?? ''}
                    onChange={(event) => setForm((current) => ({ ...current, actionEnglishName: event.target.value }))}
                    placeholder="例如：Natural Squat"
                  />
                </label>
                <label className="conversion-description-field">
                  <span>动作简介</span>
                  <textarea
                    value={form.actionDescription ?? ''}
                    onChange={(event) => setForm((current) => ({ ...current, actionDescription: event.target.value }))}
                    placeholder="例如：人物从自然站立缓慢蹲下，再回到站立，适合身体动作驱动。"
                    rows={2}
                  />
                  <small>会显示在动作资产详情中，方便之后挑选和导入 UE。</small>
                </label>
              </div>

              <div className="conversion-action-row">
                <button className="primary-button" disabled={submitting || !selectedSource} onClick={() => void handleCreate()} type="button">
                  {submitting ? '正在创建任务' : '开始转换骨骼动画'}
                </button>
                <small>转换会占用显卡和处理器，任务会逐个执行。</small>
              </div>
            </div>
          </div>
        </details>

        <details className="fold-panel conversion-fold">
          <summary>
            <span>UE 5.8 高级路径</span>
            <small>环境已经配置好时可以折叠</small>
          </summary>
          <div className="conversion-path-grid">
            <label>
              <span>UE 5.8 命令行程序</span>
              <input value={form.ueEditorPath ?? ''} onChange={(event) => setForm((current) => ({ ...current, ueEditorPath: event.target.value }))} />
            </label>
            <label>
              <span>专用 MetaHuman 转换工程</span>
              <input value={form.ueProjectPath ?? ''} onChange={(event) => setForm((current) => ({ ...current, ueProjectPath: event.target.value }))} />
              <small>必须是绑定 UE 5.8 的工程，不会升级原来的 5.7 工程。</small>
            </label>
            <label>
              <span>UE 资产保存目录</span>
              <input value={form.targetFolder ?? ''} onChange={(event) => setForm((current) => ({ ...current, targetFolder: event.target.value }))} />
            </label>
            <label>
              <span>MetaHuman 面部骨骼路径</span>
              <input value={form.faceSkeletonPath ?? ''} onChange={(event) => setForm((current) => ({ ...current, faceSkeletonPath: event.target.value }))} />
            </label>
            <label>
              <span>身体目标骨骼网格路径（可选）</span>
              <input value={form.bodySkeletalMeshPath ?? ''} onChange={(event) => setForm((current) => ({ ...current, bodySkeletalMeshPath: event.target.value }))} />
              <small>留空时按视频中人物比例创建身体骨骼动画。</small>
            </label>
          </div>
        </details>
        {message && <p className="notice-text">{message}</p>}
      </section>

      <section className="conversion-workspace">
        <div className="panel conversion-list-panel">
          <div className="panel-title compact-title">
            <div>
              <h2>转换任务队列</h2>
              <p>任务按创建顺序逐个使用 UE 5.8。</p>
            </div>
          </div>
          <div className="conversion-list">
            {jobs.map((job) => (
              <button className={activeJob?.id === job.id ? `conversion-list-item active ${job.status}` : `conversion-list-item ${job.status}`} key={job.id} onClick={() => onJobSelect(job.id)} type="button">
                <span className="stage-dot" />
                <span>
                  <strong>{displayName(job.sourceVideoName)}</strong>
                  <small>{conversionModeLabels[job.mode]}{job.mode !== 'body' ? ` · ${getFaceMotionModeLabel(job.faceMotionMode)}` : ''} · {new Date(job.createdAt).toLocaleString()}</small>
                  {job.status === 'failed' && job.error && <small className="conversion-list-error">失败原因：{job.error}</small>}
                  <span className="mini-progress"><i style={{ width: `${job.progress}%` }} /></span>
                </span>
                <em>{conversionStatusLabels[job.status]}</em>
              </button>
            ))}
            {!jobs.length && <div className="empty-table">还没有转换任务。</div>}
          </div>
        </div>

        <div className="panel conversion-detail-panel">
          {activeJob ? (
            <>
              <div className="panel-title compact-title">
                <div>
                  <h2>任务详情</h2>
                  <p>{displayName(activeJob.sourceVideoName)} · {conversionModeLabels[activeJob.mode]}{activeJob.mode !== 'body' ? ` · ${getFaceMotionModeLabel(activeJob.faceMotionMode)}` : ''}</p>
                </div>
                <span className={`conversion-status ${activeJob.status}`}>{conversionStatusLabels[activeJob.status]}</span>
              </div>

              <div className="conversion-progress-block">
                <div><strong>{activeJob.progress}%</strong><span>{conversionStatusLabels[activeJob.status]}</span></div>
                <span className="conversion-progress"><i style={{ width: `${activeJob.progress}%` }} /></span>
              </div>

              <div className="conversion-steps">
                {activeJob.steps.map((step, index) => (
                  <div className={`conversion-step ${step.status}`} key={step.key}>
                    <span>{index + 1}</span>
                    <div>
                      <strong>{step.title}</strong>
                      <small>{step.description}</small>
                    </div>
                  </div>
                ))}
              </div>

              {activeJob.error && <p className="error-text">{activeJob.error}</p>}

              {outputRows.length > 0 && (
                <details className="fold-panel conversion-fold output-fold" open>
                  <summary>
                    <span>已生成的骨骼动画资产</span>
                    <small>已核验 UE 资产路径和本地 FBX 文件</small>
                  </summary>
                  <div className="conversion-outputs">
                    {outputRows.map((item) => (
                      <div key={item.label}>
                        <strong>{item.label}</strong>
                        <span>{item.value}</span>
                      </div>
                    ))}
                    <button className="ghost-button" type="button" onClick={() => void openConversionOutput(activeJob.id)}>在资源管理器中显示结果</button>
                  </div>
                </details>
              )}

              <details className="fold-panel conversion-fold">
                <summary>
                  <span>任务日志</span>
                  <small>{activeJob.logs.length} 条记录</small>
                </summary>
                <div className="conversion-logs">
                  {activeJob.logs.map((line, index) => <p key={`${index}-${line}`}>{line}</p>)}
                </div>
              </details>

              {activeJob.status === 'failed' && (
                <button className="primary-button compact" disabled={submitting} onClick={() => void handleRetry(activeJob.id)} type="button">重新转换</button>
              )}
            </>
          ) : (
            <p className="empty-state">选择一个任务查看转换进度和输出资产。</p>
          )}
        </div>
      </section>
    </section>
  );
}

function formatMotionAssetSize(bytes: number) {
  if (!bytes) {
    return '大小未知';
  }
  if (bytes < 1024 * 1024) {
    return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  }
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

function MotionAssetsPage({
  assets,
  selectedAsset,
  onAssetImported,
  onAssetSelect,
  onOpenConversion
}: {
  assets: MotionAsset[];
  selectedAsset?: MotionAsset;
  onAssetImported: (asset: MotionAsset) => void;
  onAssetSelect: (assetId: string) => void;
  onOpenConversion: (conversionId: string) => void;
}) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const previewInputRef = useRef<HTMLInputElement>(null);
  const [filter, setFilter] = useState<'all' | 'face' | 'body' | 'manual' | 'uasset'>('all');
  const [search, setSearch] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [name, setName] = useState('');
  const [englishName, setEnglishName] = useState('');
  const [previewVideo, setPreviewVideo] = useState<File | null>(null);
  const [motionType, setMotionType] = useState<MotionAssetType>('body');
  const [notes, setNotes] = useState('');
  const [characterName, setCharacterName] = useState('');
  const [characterId, setCharacterId] = useState('');
  const [stateTag, setStateTag] = useState('');
  const [message, setMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [cardWidth, setCardWidth] = useState(() => {
    const saved = Number(window.localStorage.getItem('motion-asset-card-width'));
    return saved >= 180 && saved <= 420 ? saved : 180;
  });
  const [detailOpen, setDetailOpen] = useState(true);
  const [openingFolderId, setOpeningFolderId] = useState('');
  const [folderMessage, setFolderMessage] = useState('');
  const [isDownloading, setIsDownloading] = useState(false);

  useEffect(() => {
    window.localStorage.setItem('motion-asset-card-width', String(cardWidth));
  }, [cardWidth]);

  const filteredAssets = useMemo(() => assets.filter((asset) => {
    const filterMatches = filter === 'all'
      || asset.motionType === filter
      || (filter === 'manual' && asset.source === 'manual_upload')
      || (filter === 'uasset' && asset.format === 'uasset');
    const query = search.trim().toLowerCase();
    const searchMatches = !query || [asset.name, asset.englishName, asset.fileName, asset.sourceVideoName, asset.characterName, asset.stateTag, asset.notes]
      .filter(Boolean)
      .some((value) => String(value).toLowerCase().includes(query));
    return filterMatches && searchMatches;
  }), [assets, filter, search]);

  async function handleImport(event: React.FormEvent) {
    event.preventDefault();
    if (!file) {
      setMessage('请先选择一个 FBX 或 UASSET 骨骼文件。');
      return;
    }
    setSubmitting(true);
    setMessage('');
    try {
      const asset = await uploadMotionAsset({ file, name, englishName, motionType, notes, previewVideo, characterId, characterName, stateTag });
      onAssetImported(asset);
      setFile(null);
      setName('');
      setEnglishName('');
      setPreviewVideo(null);
      setNotes('');
      setCharacterName('');
      setCharacterId('');
      setStateTag('');
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
      if (previewInputRef.current) {
        previewInputRef.current.value = '';
      }
      setMessage('骨骼文件已复制到动作资产库。');
    } catch (error) {
      setMessage(error instanceof Error ? error.message : String(error));
    } finally {
      setSubmitting(false);
    }
  }

  function playMotionPreview(event: React.MouseEvent<HTMLElement>) {
    const video = event.currentTarget.querySelector('video');
    void video?.play().catch(() => undefined);
  }

  function pauseMotionPreview(event: React.MouseEvent<HTMLElement>) {
    const video = event.currentTarget.querySelector('video');
    if (video) {
      video.pause();
      video.currentTime = 0;
    }
  }

  async function handleOpenAssetFolder(asset: MotionAsset) {
    setOpeningFolderId(asset.id);
    setFolderMessage('正在打开骨骼文件夹。');
    try {
      await openMotionAssetFolder(asset.id);
      setFolderMessage(`已打开“${asset.name}”所在文件夹。`);
    } catch (error) {
      setFolderMessage(error instanceof Error ? error.message : String(error));
    } finally {
      setOpeningFolderId('');
    }
  }

  async function handleBatchDownload() {
    if (!filteredAssets.length) return;
    setIsDownloading(true);
    setFolderMessage(`正在打包 ${filteredAssets.length} 个骨骼资产...`);
    try {
      const blob = await downloadMotionAssets(filteredAssets.map((asset) => asset.id));
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `AI2MHrig_骨骼资产_${new Date().toISOString().slice(0, 10)}.zip`;
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      setFolderMessage(`已下载 ${filteredAssets.length} 个骨骼资产；压缩包按角色和状态分文件夹。`);
    } catch (error) {
      setFolderMessage(error instanceof Error ? error.message : String(error));
    } finally {
      setIsDownloading(false);
    }
  }

  return (
    <section className="motion-assets-page">
      <section className="panel motion-assets-header">
        <div className="panel-title motion-assets-title">
          <div>
            <h2>动作资产库</h2>
            <p>集中管理转换成功的骨骼动画和你手动选择的本地骨骼文件。</p>
          </div>
          <div className="motion-asset-metrics">
            <span><strong>{assets.length}</strong>全部资产</span>
            <span><strong>{assets.filter((asset) => asset.motionType === 'body').length}</strong>身体</span>
            <span><strong>{assets.filter((asset) => asset.motionType === 'face').length}</strong>面部</span>
          </div>
        </div>

        <details className="fold-panel motion-import-fold" open>
          <summary>
            <span>手动导入骨骼文件</span>
            <small>支持 FBX 通用骨骼动画文件和 UASSET 虚幻引擎资产文件</small>
          </summary>
          <form className="motion-import-form" onSubmit={(event) => void handleImport(event)}>
            <label className="motion-file-field">
              <span>选择骨骼文件</span>
              <input
                accept=".fbx,.uasset"
                onChange={(event) => {
                  const nextFile = event.target.files?.[0] ?? null;
                  setFile(nextFile);
                  if (nextFile && !name) {
                    const baseName = nextFile.name.replace(/\.(fbx|uasset)$/i, '');
                    setName(baseName);
                    if (/^[\x00-\x7f]+$/.test(baseName) && !englishName) {
                      setEnglishName(baseName.replace(/[_-]+/g, ' '));
                    }
                  }
                }}
                ref={fileInputRef}
                type="file"
              />
              <small>文件会复制到本项目的动作资产目录，不会修改原文件。</small>
            </label>
            <label>
              <span>中文动作名</span>
              <input value={name} onChange={(event) => setName(event.target.value)} placeholder="例如：自然蹲起" />
            </label>
            <label>
              <span>英文动作名</span>
              <input value={englishName} onChange={(event) => setEnglishName(event.target.value)} placeholder="例如：Natural Squat" />
            </label>
            <label>
              <span>动作范围</span>
              <select value={motionType} onChange={(event) => setMotionType(event.target.value as MotionAssetType)}>
                {(Object.entries(motionAssetTypeLabels) as Array<[MotionAssetType, string]>).map(([value, label]) => (
                  <option key={value} value={value}>{label}</option>
                ))}
              </select>
            </label>
            <label>
              <span>角色名称</span>
              <input value={characterName} onChange={(event) => setCharacterName(event.target.value)} placeholder="例如：林晓" />
            </label>
            <label>
              <span>角色归档编号</span>
              <input value={characterId} onChange={(event) => setCharacterId(event.target.value)} placeholder="与人物图片一致" />
            </label>
            <label>
              <span>状态分类</span>
              <input value={stateTag} onChange={(event) => setStateTag(event.target.value)} placeholder="例如：思考、待机" />
            </label>
            <label className="motion-preview-file-field">
              <span>动作预览视频（可选）</span>
              <input
                accept="video/mp4,video/quicktime,video/webm,.mkv,.avi,.m4v"
                onChange={(event) => setPreviewVideo(event.target.files?.[0] ?? null)}
                ref={previewInputRef}
                type="file"
              />
            </label>
            <label className="motion-notes-field">
              <span>备注</span>
              <input value={notes} onChange={(event) => setNotes(event.target.value)} placeholder="例如：来自 UE 5.6 工程，适配女性标准身体骨架" />
            </label>
            <button className="primary-button compact" disabled={submitting || !file || !name.trim() || !englishName.trim()} type="submit">
              {submitting ? '正在导入' : '导入到动作资产库'}
            </button>
          </form>
          {message && <p className="notice-text motion-import-message">{message}</p>}
        </details>
      </section>

      <section className={detailOpen ? 'motion-assets-workspace' : 'motion-assets-workspace detail-collapsed'}>
        <section className="motion-assets-list-panel">
          <div className="motion-assets-toolbar">
            <div className="motion-asset-tabs">
              {([
                ['all', '全部'],
                ['body', '身体'],
                ['face', '面部'],
                ['manual', '手动导入'],
                ['uasset', '虚幻资产']
              ] as const).map(([value, label]) => (
                <button className={filter === value ? 'active' : ''} key={value} onClick={() => setFilter(value)} type="button">
                  {label}
                </button>
              ))}
            </div>
            <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="搜索资产名、文件名或来源视频" />
            <div className="motion-view-controls">
              <div className="motion-size-control">
                <span>素材卡片大小</span>
                <button
                  aria-label="减小素材卡片"
                  disabled={cardWidth <= 180}
                  onClick={() => setCardWidth((current) => Math.max(180, current - 20))}
                  title="减小素材卡片"
                  type="button"
                >
                  −
                </button>
                <input
                  aria-label="素材卡片大小"
                  max={420}
                  min={180}
                  onChange={(event) => setCardWidth(Number(event.target.value))}
                  step={20}
                  type="range"
                  value={cardWidth}
                />
                <button
                  aria-label="增大素材卡片"
                  disabled={cardWidth >= 420}
                  onClick={() => setCardWidth((current) => Math.min(420, current + 20))}
                  title="增大素材卡片"
                  type="button"
                >
                  +
                </button>
                <output>{cardWidth} 像素</output>
              </div>
              <button className="ghost-button" onClick={() => setDetailOpen((current) => !current)} type="button">
                {detailOpen ? '收起资产详情' : '展开资产详情'}
              </button>
              <button className="primary-button compact" disabled={!filteredAssets.length || isDownloading} onClick={() => void handleBatchDownload()} type="button">
                {isDownloading ? '正在打包' : `批量下载当前结果（${filteredAssets.length}）`}
              </button>
            </div>
          </div>

          <div className="motion-asset-list" role="list" style={{ ['--motion-card-width' as string]: `${cardWidth}px` }}>
            {filteredAssets.map((asset) => (
              <article
                className={selectedAsset?.id === asset.id ? 'motion-asset-card active' : 'motion-asset-card'}
                key={asset.id}
                role="listitem"
              >
                <button
                  className="motion-asset-card-select"
                  onClick={() => onAssetSelect(asset.id)}
                  onMouseEnter={playMotionPreview}
                  onMouseLeave={pauseMotionPreview}
                  type="button"
                >
                  <span className="motion-preview-media">
                    {asset.previewVideoUrl ? (
                      <video src={absoluteMediaUrl(asset.previewVideoUrl)} muted loop playsInline preload="metadata" />
                    ) : (
                      <span className="motion-preview-empty">未添加预览视频</span>
                    )}
                    <span className={`motion-format-badge ${asset.format}`}>{asset.format === 'fbx' ? 'FBX' : 'UE'}</span>
                    <em className={asset.available ? 'available' : 'missing'}>{asset.available ? '文件可用' : '文件缺失'}</em>
                  </span>
                  <span className="motion-asset-card-body">
                    <strong>{asset.name}</strong>
                    <small className="motion-english-name">{asset.englishName}</small>
                    <span>{motionAssetTypeLabels[asset.motionType]} · {motionAssetSourceLabels[asset.source]}</span>
                    <span>{asset.characterName || '未归类角色'} · {asset.stateTag || '未分类状态'}</span>
                    <span>{formatMotionAssetSize(asset.fileSize)} · {new Date(asset.createdAt).toLocaleDateString()}</span>
                  </span>
                </button>
                <div className="motion-asset-card-actions">
                  <span>动作预览</span>
                  <button disabled={openingFolderId === asset.id} onClick={() => void handleOpenAssetFolder(asset)} type="button">
                    {openingFolderId === asset.id ? '正在打开' : '打开文件夹'}
                  </button>
                </div>
              </article>
            ))}
            {!filteredAssets.length && <div className="empty-table">当前分类还没有动作资产。</div>}
          </div>
        </section>

        {detailOpen && <details
          className="panel fold-panel motion-asset-inspector"
          onToggle={(event) => {
            if (!event.currentTarget.open) {
              setDetailOpen(false);
            }
          }}
          open
        >
          <summary>
            <span>资产详情</span>
            <small>{selectedAsset ? `${selectedAsset.name} · 可折叠` : '选择资产后查看'}</small>
          </summary>
          <div className="motion-asset-inspector-content">
          {selectedAsset ? (
            <>
              <div className="panel-title compact-title">
                <div>
                  <h2>{selectedAsset.name}</h2>
                  <p>{selectedAsset.englishName}</p>
                </div>
                <span className={`motion-detail-status ${selectedAsset.available ? 'available' : 'missing'}`}>
                  {selectedAsset.available ? '文件可用' : '文件缺失'}
                </span>
              </div>
              <div className="motion-detail-preview">
                {selectedAsset.previewVideoUrl ? (
                  <video src={absoluteMediaUrl(selectedAsset.previewVideoUrl)} controls loop playsInline preload="metadata" />
                ) : (
                  <div className="motion-preview-empty">这个资产还没有动作预览视频。</div>
                )}
              </div>
              <div className="motion-asset-summary">
                <div><span>中文动作名</span><strong>{selectedAsset.name}</strong></div>
                <div><span>英文动作名</span><strong>{selectedAsset.englishName}</strong></div>
                <div><span>动作范围</span><strong>{motionAssetTypeLabels[selectedAsset.motionType]}</strong></div>
                <div><span>文件格式</span><strong>{selectedAsset.format === 'fbx' ? 'FBX 通用交换文件' : 'UASSET 虚幻资产'}</strong></div>
                <div><span>文件大小</span><strong>{formatMotionAssetSize(selectedAsset.fileSize)}</strong></div>
              </div>
              <div className="button-row motion-asset-actions">
                <button className="primary-button compact" disabled={openingFolderId === selectedAsset.id} onClick={() => void handleOpenAssetFolder(selectedAsset)} type="button">
                  {openingFolderId === selectedAsset.id ? '正在打开' : '打开骨骼文件夹'}
                </button>
                <a className="ghost-button motion-download" href={absoluteMediaUrl(selectedAsset.fileUrl)} download={selectedAsset.fileName}>
                  下载副本
                </a>
                {selectedAsset.sourceConversionId && (
                  <button className="ghost-button" onClick={() => onOpenConversion(selectedAsset.sourceConversionId!)} type="button">
                    查看来源任务
                  </button>
                )}
              </div>
              <details className="fold-panel motion-path-fold" open>
                <summary><span>文件与骨架信息</span><small>导入目标工程时用于核对</small></summary>
                <div className="motion-path-list">
                  <div><strong>本地文件</strong><span>{selectedAsset.filePath}</span></div>
                  {selectedAsset.ueAnimationAssetPath && <div><strong>原 UE 动画路径</strong><span>{selectedAsset.ueAnimationAssetPath}</span></div>}
                  {selectedAsset.skeletonAssetPath && <div><strong>原骨架路径</strong><span>{selectedAsset.skeletonAssetPath}</span></div>}
                  {selectedAsset.sourceVideoName && <div><strong>来源视频</strong><span>{selectedAsset.sourceVideoName}</span></div>}
                  {selectedAsset.notes && <div><strong>备注</strong><span>{selectedAsset.notes}</span></div>}
                </div>
              </details>
            </>
          ) : (
            <p className="empty-state">选择一个动作资产查看详情。</p>
          )}
          </div>
        </details>}
      </section>
      {folderMessage && <p className="notice-text motion-folder-toast">{folderMessage}</p>}

      <details className="panel fold-panel motion-tutorial-fold">
        <summary>
          <span>导入到自己的 MetaHuman 工程教程</span>
          <small>按文件类型查看完整步骤，平时可以折叠</small>
        </summary>
        <div className="motion-tutorial-content">
          <section>
            <h3>开始前先确认</h3>
            <ol>
              <li><strong>确认虚幻引擎版本。</strong><span>目标工程版本最好与生成资产的版本一致；跨版本时优先使用 FBX 文件。</span></li>
              <li><strong>备份目标工程。</strong><span>至少备份准备修改的电影序列和角色蓝图，避免骨架选择错误后难以恢复。</span></li>
              <li><strong>找到目标角色骨架。</strong><span>打开 MetaHuman 角色蓝图，身体组件使用的是身体骨架，面部组件使用的是面部骨架，两者不能混用。</span></li>
            </ol>
          </section>

          <section>
            <h3>FBX 文件导入方法（推荐）</h3>
            <ol>
              <li><strong>创建保存目录。</strong><span>在内容浏览器中创建例如“内容/AI2MH/动作”的目录。</span></li>
              <li><strong>点击导入。</strong><span>选择资产详情中的 FBX 文件。FBX 是不同软件之间传递骨骼动画的通用文件。</span></li>
              <li><strong>关闭网格体导入。</strong><span>在导入设置中取消“导入网格体”，打开“导入动画”，因为这里只需要动作，不需要再生成一个人物模型。</span></li>
              <li><strong>选择正确骨架。</strong><span>身体动作选择目标 MetaHuman 身体组件使用的骨架；面部动作选择 Face_Archetype_Skeleton，也就是 MetaHuman 的标准面部骨架。</span></li>
              <li><strong>完成并检查。</strong><span>导入后双击动画，确认人物没有扭曲、关节方向正常、帧数和时长正确。</span></li>
            </ol>
          </section>

          <section>
            <h3>放入电影序列</h3>
            <ol>
              <li><strong>打开电影序列。</strong><span>把 MetaHuman 角色加入序列，并展开角色下面的 Body 身体组件或 Face 面部组件。</span></li>
              <li><strong>添加动画轨道。</strong><span>在对应组件下添加“骨骼动画”轨道，再选择刚导入的动画。</span></li>
              <li><strong>面部和身体分别放置。</strong><span>面部动画放在 Face 轨道，身体动画放在 Body 轨道；需要同时驱动时让两段动画从同一帧开始。</span></li>
              <li><strong>检查播放范围。</strong><span>让电影序列的开始和结束帧覆盖完整动画，再播放检查脚底滑动和身体穿插。</span></li>
            </ol>
          </section>

          <section>
            <h3>UASSET 文件导入方法</h3>
            <ol>
              <li><strong>优先使用“迁移”。</strong><span>如果能打开原工程，请在资产上选择“资产操作 → 迁移”，这样虚幻引擎会一起复制依赖文件。</span></li>
              <li><strong>手动复制有限制。</strong><span>只有引擎版本一致且依赖完整时，才建议关闭编辑器后把 UASSET 文件复制到目标工程 Content 目录，并保持原来的相对目录结构。</span></li>
              <li><strong>不要直接双击文件。</strong><span>UASSET 不是普通模型文件，必须放进虚幻工程的 Content 目录后由内容浏览器读取。</span></li>
            </ol>
          </section>

          <section className="motion-troubleshooting">
            <h3>常见问题</h3>
            <p><strong>人物严重扭曲：</strong>通常是导入时选错身体骨架，应删除错误动画后重新选择目标角色实际使用的骨架。</p>
            <p><strong>动画不播放：</strong>检查动画是否放在正确的 Body 或 Face 组件轨道，并确认片段没有被其他动画覆盖。</p>
            <p><strong>UASSET 显示缺失：</strong>通常是缺少依赖文件或引擎版本不一致，改用 FBX 导入最稳妥。</p>
          </section>
        </div>
      </details>
    </section>
  );
}

function SettingsPage({
  settings,
  message,
  onChange,
  onSave
}: {
  settings: ProviderSettings;
  message: string;
  onChange: (settings: ProviderSettings) => void;
  onSave: (settings: ProviderSettings) => Promise<void>;
}) {
  return (
    <section className="panel">
      <div className="panel-title">
        <div>
          <h2>设置</h2>
          <p>集中管理视频生成平台、账号槽、虚幻引擎路径和本地存储位置。</p>
        </div>
      </div>
      <ProviderSettingsForm settings={settings} onChange={onChange} />
      <button className="primary-button compact" type="button" onClick={() => void onSave(settings)}>
        保存设置
      </button>
      {message && <p className="notice-text">{message}</p>}
    </section>
  );
}

function PlaceholderPage({ title, kind }: { title: string; kind: string }) {
  return (
    <section className="panel placeholder-panel">
      <div>
        <p className="eyebrow">{kind}</p>
        <h2>{title}模块壳子已就位</h2>
        <p>第一阶段素材池跑通后，这里会接虚幻引擎转换任务、动作资产和智能规则。</p>
      </div>
    </section>
  );
}

function JobDetail({ job }: { job: JobRecord }) {
  return (
    <div className="job-detail">
      <div className="status-row">
        <strong>{statusLabels[job.status]}</strong>
        <span>{new Date(job.updatedAt).toLocaleString()}</span>
      </div>

      <div className="model-status-card job-parameter-summary">
        <div><span>模型</span><strong>{job.input.modelName || '旧任务未记录'}</strong></div>
        <div><span>比例与时长</span><strong>{job.input.aspectRatio || '未记录'} · {job.input.duration} 秒</strong></div>
        <div><span>积分消耗</span><strong>{getJobCostDisplay(job)}</strong></div>
      </div>

      <div className="stage-list">
        {job.stages.map((stage) => (
          <div key={stage.key} className={`stage ${stage.status}`}>
            <span className="stage-dot" />
            <div>
              <strong>{stage.title}</strong>
              <p>{stage.description}</p>
            </div>
          </div>
        ))}
      </div>

      <div className="preview-grid">
        <div>
          <h3>输入图片</h3>
          <img className="media-preview" src={absoluteMediaUrl(job.input.imageUrl)} alt="任务输入" />
        </div>
        <div>
          <h3>生成视频 / 预览</h3>
          {job.outputs.videoUrl ? (
            /\.(mp4|webm|mov)$/i.test(job.outputs.videoUrl) ? (
              <video className="media-preview" src={absoluteMediaUrl(job.outputs.videoUrl)} controls />
            ) : (
              <img className="media-preview" src={absoluteMediaUrl(job.outputs.videoUrl)} alt="视频预览占位" />
            )
          ) : (
            <div className="video-placeholder">等待视频生成...</div>
          )}
        </div>
      </div>

      {job.error && <p className="error-text">{job.error}</p>}

      <details className="fold-panel">
        <summary>任务日志</summary>
        <ul className="logs">
          {job.logs.map((log, index) => (
            <li key={`${log}-${index}`}>{log}</li>
          ))}
        </ul>
      </details>
    </div>
  );
}

function JobHistoryPanel({ jobs, activeJobId, onJobSelect }: { jobs: JobRecord[]; activeJobId?: string; onJobSelect: (jobId: string) => void }) {
  const [page, setPage] = useState(1);
  const pageSize = 6;
  const totalPages = Math.max(1, Math.ceil(jobs.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const visibleJobs = jobs.slice((safePage - 1) * pageSize, safePage * pageSize);

  useEffect(() => {
    if (page > totalPages) setPage(totalPages);
  }, [page, totalPages]);

  return (
    <div className="panel history-panel">
      <div className="panel-title">
        <div>
          <h2>历史任务</h2>
          <p>共 {jobs.length} 条，生成成功后会自动登记到源视频素材库。</p>
        </div>
      </div>

      {visibleJobs.length ? (
        <div className="history-card-list">
          {visibleJobs.map((job) => (
            <button
              key={job.jobId}
              className={job.jobId === activeJobId ? 'history-job-card active' : 'history-job-card'}
              onClick={() => onJobSelect(job.jobId)}
              type="button"
            >
              <span className="history-thumb">
                {job.outputs.videoUrl && /\.(mp4|webm|mov)$/i.test(job.outputs.videoUrl) ? (
                  <video src={absoluteMediaUrl(job.outputs.videoUrl)} muted preload="metadata" />
                ) : (
                  <img src={absoluteMediaUrl(job.input.imageUrl)} alt="任务参考图" />
                )}
                <em>{statusLabels[job.status]}</em>
              </span>
              <span className="history-job-content">
                <strong>{displayName(job.input.action || job.jobId)}</strong>
                <span className="history-meta-grid">
                  <small><b>比例</b>{job.input.aspectRatio || '未记录'}</small>
                  <small><b>时长</b>{job.input.duration} 秒</small>
                  <small><b>模型</b>{job.input.modelName || '旧任务未记录'}</small>
                  <small><b>清晰度</b>{getResolutionLabel(job.input.resolution as ResolutionOption)}</small>
                  <small><b>消耗</b>{getJobCostDisplay(job)}</small>
                  <small><b>日期</b>{new Date(job.createdAt).toLocaleDateString()}</small>
                </span>
              </span>
            </button>
          ))}
        </div>
      ) : (
        <p className="empty-state">还没有历史任务。</p>
      )}
      {totalPages > 1 && (
        <div className="pagination-row">
          <button type="button" disabled={safePage <= 1} onClick={() => setPage((current) => Math.max(1, current - 1))}>上一页</button>
          <span>第 {safePage} / {totalPages} 页</span>
          <button type="button" disabled={safePage >= totalPages} onClick={() => setPage((current) => Math.min(totalPages, current + 1))}>下一页</button>
        </div>
      )}
    </div>
  );
}

function MetricCard({ label, value, hint }: { label: string; value: number; hint: string }) {
  return (
    <article className="metric-card">
      <span>{label}</span>
      <strong>{value}</strong>
      <small>{hint}</small>
    </article>
  );
}

function PipelineStep({ title, description, status }: { title: string; description: string; status: string }) {
  return (
    <article className="pipeline-step">
      <span>{status}</span>
      <strong>{title}</strong>
      <p>{description}</p>
    </article>
  );
}

function JobMiniList({ jobs }: { jobs: JobRecord[] }) {
  if (!jobs.length) {
    return <p className="empty-state">还没有任务。</p>;
  }

  return (
    <div className="mini-list">
      {jobs.map((job) => (
        <div key={job.jobId} className="mini-row">
          <span>
            <strong>{displayName(job.input.action || job.jobId)}</strong>
            <small>{new Date(job.createdAt).toLocaleString()}</small>
          </span>
          <em>{statusLabels[job.status]}</em>
        </div>
      ))}
    </div>
  );
}
