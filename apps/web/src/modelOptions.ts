import type { VideoProviderId } from '@ai2mhrig/shared';

export type ResolutionOption = '480p' | '720p' | '1080p' | '4k';

export type VideoModelOption = {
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

export type ImageModelOption = {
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

export const imageModelOptions: ImageModelOption[] = [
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
    note: '用户口中的 nano pro 在 LibTV 当前列表中对应 Lib Navo Pro。'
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
    label: 'Lib Image（低消耗）',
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
    note: '适合作为首批样张模型。'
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
    note: '清晰度由质量里的 2K / 4K 控制。'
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
    note: '适合更精细的人脸一致性测试。'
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
  ...[
    ['Qwen Image', 'Qwen Image', '文字理解强，主要用于中文提示词理解对比'],
    ['悠船 V8.1', '悠船 V8.1（写实审美）', '电影感和画面细节较强'],
    ['悠船 V7', '悠船 V7（电影质感）', '适合创意人物与电影质感画面'],
    ['悠船 Niji 7', '悠船 Niji 7（动漫风格）', '风格化人物，不建议作为写实骨骼参考主模型'],
    ['Seedream 4.5', 'Seedream 4.5', '多人物一致性较好，适合中文人物提示词'],
    ['Z-image Turbo', 'Z-image Turbo（极速写实）', '生成速度快，适合低成本筛选写实人物'],
    ['Lib Navo', 'Lib Navo（基础版）', '语义理解较强，适合基础图片生成与编辑'],
    ['Qwen Edit', 'Qwen Edit（图片编辑）', '主要用于修改已有图片'],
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

export const jimengModelOptions: VideoModelOption[] = [
  ['seedance2.0mini', 'Seedance 2.0 Mini', false, ['720p'], '720p', 4, 15, 4, { '720p': '预估 36 点 / 4 秒' }, '低消耗，适合快速试素材', '即梦限制：该模型只支持 720p。'],
  ['seedance2.0fast', 'Seedance 2.0 Fast', false, ['720p'], '720p', 4, 15, 4, { '720p': '预估 60 点 / 4 秒' }, '速度优先，质量比 Mini 稳', '即梦限制：该模型只支持 720p。'],
  ['seedance2.0', 'Seedance 2.0', false, ['720p'], '720p', 4, 15, 4, { '720p': '预估 90 点 / 4 秒' }, '质量优先，适合正式素材', '非 VIP 2.0 只支持 720p。'],
  ['seedance2.0fast_vip', 'Seedance 2.0 Fast VIP', true, ['720p'], '720p', 4, 15, 4, { '720p': '预估 90 点 / 4 秒' }, 'VIP 快速通道', '即梦当前说明：该模型仍只支持 720p。'],
  ['seedance2.0_vip', 'Seedance 2.0 VIP', true, ['720p', '1080p', '4k'], '1080p', 4, 15, 4, { '720p': '预估 120 点 / 4 秒', '1080p': '预估 180 点 / 4 秒', '4k': '预估 320 点 / 4 秒' }, 'VIP 高质量模型，支持 1080p / 4K', '只有 seedance2.0_vip 支持 720p、1080p、4K。'],
  ['seedance1.5pro', 'Seedance 1.5 Pro', false, ['720p'], '720p', 4, 12, 4, { '720p': '预估 75 点 / 4 秒' }, '老一代高质量模型', '支持 4-12 秒，清晰度只支持 720p。'],
  ['seedance1.0fast', 'Seedance 1.0 Fast', false, ['720p'], '720p', 3, 10, 4, { '720p': '预估 40 点 / 4 秒' }, '低到中等消耗', '适合便宜试错，只支持 720p。'],
  ['seedance1.0', 'Seedance 1.0', false, ['720p'], '720p', 3, 10, 4, { '720p': '预估 55 点 / 4 秒' }, '旧模型稳定档', '适合兼容性测试，只支持 720p。']
].map(([value, label, vip, resolutions, defaultResolution, min, max, durationDefault, costByResolution, state, note]) => ({
  value: value as string,
  label: label as string,
  vendor: '即梦',
  vip: vip as boolean,
  modeType: 'image2video',
  resolutions: resolutions as ResolutionOption[],
  defaultResolution: defaultResolution as ResolutionOption,
  duration: { min: min as number, max: max as number, default: durationDefault as number },
  costByResolution: costByResolution as Partial<Record<ResolutionOption, string>>,
  state: state as string,
  note: note as string
}));

export const libtvModelOptions: VideoModelOption[] = [
  ['Seedance 2.0 Mini', 'Seedance 2.0 Mini', true, ['480p', '720p'], '480p', 4, 15, 4, { '480p': '预估低消耗', '720p': '预估中低消耗' }, '已验证，可生成 4 秒面部素材', '支持 480p / 720p。'],
  ['Seedance 2.0 Fast VIP', 'Seedance 2.0 Fast VIP', true, ['480p', '720p', '1080p', '4k'], '720p', 4, 15, 4, { '480p': '预估中等消耗', '720p': '预估中高消耗', '1080p': '预估高消耗', '4k': '预估很高消耗' }, '会员快速通道，质量更高', '支持更高清晰度。'],
  ['Seedance 2.0 VIP', 'Seedance 2.0 VIP', true, ['480p', '720p', '1080p', '4k'], '1080p', 4, 15, 4, { '480p': '预估中等消耗', '720p': '预估中高消耗', '1080p': '预估高消耗', '4k': '预估很高消耗' }, 'LibTV 最强 Seedance 2.0 档位', '支持 480p / 720p / 1080p / 4K。'],
  ['Happy Horse 1.1', 'Happy Horse 1.1', true, ['720p'], '720p', 4, 15, 4, { '720p': '预估中高消耗' }, '阿里视频模型，一致性与视听质量更可控', '适合后续测试动作幅度更大的素材。'],
  ['Happy Horse 1.0', 'Happy Horse 1.0', true, ['720p'], '720p', 4, 15, 4, { '720p': '预估中等消耗' }, '阿里视频模型，支持多参数生成', '备选测试模型。'],
  ['Kling O3', 'Kling O3', true, ['720p'], '720p', 4, 10, 5, { '720p': '预估高消耗' }, '可灵编辑/参考一致性模型', '更适合参考一致性与多镜头。'],
  ['Kling 3.0 Turbo', 'Kling 3.0 Turbo', true, ['720p'], '720p', 4, 10, 5, { '720p': '预估高消耗' }, '高质感视频生成模型', '适合正式质量测试。'],
  ['Kling 3.0', 'Kling 3.0', true, ['720p'], '720p', 4, 10, 5, { '720p': '预估高消耗' }, '高质感视频生成模型', '适合正式质量测试。'],
  ['Wan 2.7', 'Wan 2.7', false, ['720p'], '720p', 4, 15, 5, { '720p': '预估中等消耗' }, '全能参考模型', '适合泛化参考测试。'],
  ['Wan 2.6', 'Wan 2.6', false, ['720p'], '720p', 4, 15, 5, { '720p': '预估中等消耗' }, '音画同步，支持多机位镜头', '备选视频模型。'],
  ['Hailuo 2.3 Fast', 'Hailuo 2.3 Fast', false, ['720p'], '720p', 4, 10, 5, { '720p': '预估中低消耗' }, '动作、表情、镜头表达较快', '可作为省时间的备选。'],
  ['Hailuo 2.3', 'Hailuo 2.3', false, ['720p'], '720p', 4, 10, 5, { '720p': '预估中等消耗' }, '更高质感的海螺模型', '适合动作幅度测试。'],
  ['Seedance1.5 Pro', 'Seedance 1.5 Pro', false, ['720p'], '720p', 4, 12, 4, { '720p': '预估中高消耗' }, '老一代高质量 Seedance', '支持最长 12 秒。'],
  ['Seedance 1.0 Pro', 'Seedance 1.0 Pro', true, ['1080p'], '1080p', 4, 10, 4, { '1080p': '预估高消耗' }, '高精度提示词理解，1080p', 'LibTV 模型描述标注 1080P。'],
  ['Seedance 1.0 Lite', 'Seedance 1.0 Lite', true, ['720p'], '720p', 4, 10, 4, { '720p': '预估低消耗' }, '轻量快速', '适合快速试错。'],
  ['Kling 2.6', 'Kling 2.6', true, ['720p'], '720p', 4, 10, 5, { '720p': '预估中高消耗' }, '可灵 2.6，直出音画同步', '适合动作质量对比。'],
  ['Kling 2.5', 'Kling 2.5', true, ['720p'], '720p', 4, 10, 5, { '720p': '预估中等消耗' }, '速度快、效果稳定、性价比高', '适合动作幅度稍大的素材。'],
  ['Kling 2.1', 'Kling 2.1', true, ['720p'], '720p', 4, 10, 5, { '720p': '预估中等消耗' }, '支持首尾帧，图生视频效果较稳', '适合首尾帧方向后续扩展。'],
  ['OmniHuman 1.5', 'OmniHuman 1.5', true, ['720p'], '720p', 4, 15, 5, { '720p': '预估高消耗' }, '多模态数字人视频生成', '和数字人方向相关，后续可专门验证。'],
  ['Pixverse V5.5', 'Pixverse V5.5', true, ['720p'], '720p', 4, 10, 5, { '720p': '预估中等消耗' }, '玩法丰富的视频模型', '作为风格化对比备选。']
].map(([value, label, vip, resolutions, defaultResolution, min, max, durationDefault, costByResolution, state, note]) => ({
  value: value as string,
  label: label as string,
  vendor: 'LibTV',
  vip: vip as boolean,
  modeType: 'singleImage2video',
  resolutions: resolutions as ResolutionOption[],
  defaultResolution: defaultResolution as ResolutionOption,
  duration: { min: min as number, max: max as number, default: durationDefault as number },
  costByResolution: costByResolution as Partial<Record<ResolutionOption, string>>,
  state: state as string,
  note: note as string
}));

const mockModelOptions: VideoModelOption[] = [{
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
}];

export function getModelOptions(provider: VideoProviderId) {
  if (provider === 'jimeng') return jimengModelOptions;
  if (provider === 'libtv') return libtvModelOptions;
  return mockModelOptions;
}

export function getCustomModelOption(modelValue: string): VideoModelOption {
  return {
    value: modelValue,
    label: modelValue || '自定义模型',
    vendor: '自定义',
    modeType: 'custom',
    resolutions: ['720p'],
    defaultResolution: '720p',
    duration: { min: 4, max: 15, default: 4 },
    costByResolution: { '720p': '按平台实际扣除' },
    state: '当前配置中的自定义模型',
    note: '节点会把模型名称原样交给平台。'
  };
}

export function getSelectedModel(provider: VideoProviderId, modelValue: string) {
  return getModelOptions(provider).find((option) => option.value === modelValue) ?? getCustomModelOption(modelValue);
}

export function clampDuration(duration: number, model: VideoModelOption) {
  if (!Number.isFinite(duration)) return model.duration.default;
  return Math.min(model.duration.max, Math.max(model.duration.min, duration));
}

export function normalizeResolutionForModel(resolution: string, model: VideoModelOption) {
  return model.resolutions.includes(resolution as ResolutionOption) ? (resolution as ResolutionOption) : model.defaultResolution;
}

export function getResolutionCost(model: VideoModelOption, resolution: string) {
  return model.costByResolution[resolution as ResolutionOption] ?? '按平台实际扣除';
}

export function getResolutionLabel(resolution: ResolutionOption | string) {
  return resolution === '4k' ? '4K' : resolution;
}

export function getSelectedImageModel(modelName: string) {
  return imageModelOptions.find((option) => option.value === modelName) ?? imageModelOptions[0];
}

export function normalizeImageSetting(value: string, options: string[], fallback: string) {
  return options.includes(value) ? value : fallback;
}
