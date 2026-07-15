import { useMemo, useState } from 'react';
import { FileVideo, Heart, Image as ImageIcon, Play, Search, Trash2 } from 'lucide-react';
import type { MotionAsset, ProviderSettings, ReferenceImageAsset, SourceVideoAsset, VideoProviderId } from '@ai2mhrig/shared';
import {
  clampDuration,
  getCustomModelOption,
  getModelOptions,
  getResolutionCost,
  getResolutionLabel,
  getSelectedImageModel,
  getSelectedModel,
  imageModelOptions,
  normalizeImageSetting,
  normalizeResolutionForModel
} from './modelOptions';
import { videoPromptCategories, videoPromptPresets, type VideoPromptPreset } from './promptPresets';
import { dataTypeLabels, runStateLabels, type WorkflowConfigValue, type WorkflowNode } from './workflowTypes';
import { openMotionAssetFolder } from './api';

interface WorkflowInspectorProps {
  node?: WorkflowNode;
  referenceImages: ReferenceImageAsset[];
  sourceVideos: SourceVideoAsset[];
  motionAssets: MotionAsset[];
  providerSettings: ProviderSettings | null;
  onConfig: (nodeId: string, key: string, value: WorkflowConfigValue) => void;
  onText: (nodeId: string, key: 'label' | 'description', value: string) => void;
  onRun: (nodeId: string) => void;
  onDelete: (nodeId: string) => void;
  onUploadImage: (nodeId: string, file: File) => void;
  onUploadVideo: (nodeId: string, file: File) => void;
}

const outputModeOptions = [
  { value: 'face', label: '面部驱动' },
  { value: 'body', label: '全身动作' },
  { value: 'face_and_body', label: '面部 + 全身' }
];

const ratioOptions = ['16:9', '9:16', '1:1', '4:3', '3:4'];
const imageRatioFallback = ['1:1', '2:3', '3:4', '4:3', '3:2', '9:16', '16:9'];

const actionCategoryOptions = [
  { value: 'face', label: '面部表情' },
  { value: 'body', label: '身体动作' },
  { value: 'face_body', label: '面部 + 身体' },
  { value: 'gesture', label: '手势动作' },
  { value: 'idle', label: '待机循环' },
  { value: 'speech', label: '说话辅助' }
];

const emotionOptions = [
  { label: '中性', color: '#7dd3fc' },
  { label: '开心', color: '#facc15' },
  { label: '思考', color: '#a78bfa' },
  { label: '严肃', color: '#94a3b8' },
  { label: '惊讶', color: '#fb923c' },
  { label: '疑惑', color: '#c084fc' },
  { label: '放松', color: '#86efac' }
];

function value(node: WorkflowNode, key: string) {
  return node.data.config[key] ?? '';
}

function providerValue(raw: string): VideoProviderId {
  return raw === 'jimeng' || raw === 'libtv' || raw === 'mock' ? raw : 'libtv';
}

function mediaForNode(node: WorkflowNode, referenceImages: ReferenceImageAsset[], sourceVideos: SourceVideoAsset[], motionAssets: MotionAsset[]) {
  let url = node.data.result?.url;
  let kind = node.data.result?.previewKind;
  let name = node.data.result?.name || node.data.label;
  if (!url && (node.data.kind === 'local-image' || node.data.kind === 'image-assets')) {
    const asset = referenceImages.find((item) => item.id === value(node, 'assetId')) ?? referenceImages[0];
    url = asset?.imageUrl;
    kind = 'image';
    name = asset?.name || name;
  }
  if (!url && (node.data.kind === 'local-video' || node.data.kind === 'video-assets')) {
    const asset = sourceVideos.find((item) => item.id === value(node, 'assetId')) ?? sourceVideos[0];
    url = asset?.videoUrl;
    kind = 'video';
    name = asset?.name || name;
  }
  if (!url && node.data.kind === 'motion-assets') {
    const asset = motionAssets.find((item) => item.id === value(node, 'assetId')) ?? motionAssets[0];
    url = asset?.previewVideoUrl;
    kind = url ? 'video' : 'motion';
    name = asset?.name || name;
  }
  return url && kind && kind !== 'motion' ? { url, kind, name } : undefined;
}

function MediaPreview({ node, referenceImages, sourceVideos, motionAssets }: Pick<WorkflowInspectorProps, 'node' | 'referenceImages' | 'sourceVideos' | 'motionAssets'>) {
  if (!node) return null;
  const media = mediaForNode(node, referenceImages, sourceVideos, motionAssets);
  return (
    <section className="inspector-preview-card">
      <div className="asset-picker-title"><strong>当前预览</strong><span>{media ? media.name : '暂无可预览素材'}</span></div>
      {media ? (
        <div className="inspector-media compact" onMouseEnter={(event) => { void event.currentTarget.querySelector('video')?.play().catch(() => undefined); }} onMouseLeave={(event) => { const video = event.currentTarget.querySelector('video'); if (video) { video.pause(); video.currentTime = 0; } }}>
          {media.kind === 'image' ? <img src={media.url} alt={media.name} /> : <video src={media.url} controls loop playsInline preload="metadata" />}
        </div>
      ) : (
        <div className="inspector-preview-empty">运行节点或选择素材后会显示预览。</div>
      )}
    </section>
  );
}

function AssetPicker({
  type,
  node,
  referenceImages,
  sourceVideos,
  motionAssets,
  onConfig
}: Pick<WorkflowInspectorProps, 'node' | 'referenceImages' | 'sourceVideos' | 'motionAssets' | 'onConfig'> & { type: 'image' | 'video' | 'motion' }) {
  if (!node) return null;
  const selectedId = String(value(node, 'assetId'));
  const choose = (assetId: string) => onConfig(node.id, 'assetId', assetId);
  const assets = type === 'image' ? referenceImages : type === 'video' ? sourceVideos : motionAssets;
  const title = type === 'image' ? '人物镜头图片' : type === 'video' ? '源视频素材' : '动作骨骼资产';
  if (!assets.length) return <div className="asset-picker-empty">{title}暂时没有素材。可以从这里导入，或先在标准工作台生成。</div>;
  return <section className="asset-picker inspector-wide">
    <div className="asset-picker-title"><strong>{title}</strong><span>共 {assets.length} 条，点击缩略图选为当前输入</span></div>
    <div className={`asset-picker-grid ${type}`}>
      {assets.map((asset) => {
        const active = asset.id === selectedId || (!selectedId && asset.id === assets[0]?.id);
        if (type === 'image') {
          const image = asset as ReferenceImageAsset;
          return <button className={active ? 'active' : ''} key={image.id} onClick={() => choose(image.id)} type="button">
            <img src={image.imageUrl} alt={image.name} /><strong>{image.name}</strong><span>{image.characterName || image.name} · {image.ageGroup} · {image.shotType}</span>
          </button>;
        }
        if (type === 'video') {
          const video = asset as SourceVideoAsset;
          return <button
            className={active ? 'active' : ''}
            key={video.id}
            onClick={() => choose(video.id)}
            onMouseEnter={(event) => { void event.currentTarget.querySelector('video')?.play().catch(() => undefined); }}
            onMouseLeave={(event) => { const media = event.currentTarget.querySelector('video'); if (media) { media.pause(); media.currentTime = 0; } }}
            type="button"
          >
            <video src={video.videoUrl} muted loop preload="metadata" playsInline /><strong>{video.name}</strong><span>{video.characterName || '未归类角色'} · {video.stateTag || video.emotion || '未分类状态'} · {video.metadata?.duration ? `${video.metadata.duration.toFixed(1)} 秒` : '时长未检测'}</span>
          </button>;
        }
        const motion = asset as MotionAsset;
        return <button className={active ? 'active' : ''} key={motion.id} onClick={() => choose(motion.id)} onMouseEnter={(event) => { void event.currentTarget.querySelector('video')?.play().catch(() => undefined); }} onMouseLeave={(event) => { const video = event.currentTarget.querySelector('video'); if (video) { video.pause(); video.currentTime = 0; } }} type="button">
          {motion.previewVideoUrl ? <video src={motion.previewVideoUrl} muted loop preload="metadata" playsInline /> : <div className="asset-file-fallback"><FileVideo size={22} /><span>FBX</span></div>}<strong>{motion.name}</strong><span>{motion.characterName || '未归类角色'} · {motion.stateTag || '未分类状态'} · {motion.available ? '文件可用' : '文件缺失'}</span>
        </button>;
      })}
    </div>
  </section>;
}

function PromptPresetPicker({ node, onConfig }: { node: WorkflowNode; onConfig: WorkflowInspectorProps['onConfig'] }) {
  const [category, setCategory] = useState(String(value(node, 'presetCategory')) || 'face-idle');
  const [search, setSearch] = useState('');
  const [favorites, setFavorites] = useState<string[]>(() => {
    try {
      return JSON.parse(window.localStorage.getItem('ai2mhrig-video-prompt-favorites') || '[]') as string[];
    } catch {
      return [];
    }
  });
  const filtered = useMemo(() => {
    const query = search.trim().toLowerCase();
    return videoPromptPresets.filter((preset) => {
      const inCategory = category === 'favorites' ? favorites.includes(preset.id) : preset.category === category;
      const hit = !query || `${preset.label}${preset.prompt}${preset.action}`.toLowerCase().includes(query);
      return inCategory && hit;
    });
  }, [category, favorites, search]);
  const selected = videoPromptPresets.find((preset) => preset.id === value(node, 'presetId')) ?? filtered[0];

  function saveFavorites(next: string[]) {
    setFavorites(next);
    window.localStorage.setItem('ai2mhrig-video-prompt-favorites', JSON.stringify(next));
  }

  function applyPreset(preset: VideoPromptPreset) {
    onConfig(node.id, 'presetCategory', preset.category);
    onConfig(node.id, 'presetId', preset.id);
    onConfig(node.id, 'prompt', preset.prompt);
    onConfig(node.id, 'negativePrompt', preset.negativePrompt);
    onConfig(node.id, 'action', preset.action);
    onConfig(node.id, 'expression', preset.expression);
    onConfig(node.id, 'outputMode', preset.outputMode);
  }

  return <section className="prompt-node-presets inspector-wide">
    <div className="preset-toolbar">
      <label><span>预设分类</span><select value={category} onChange={(event) => { setCategory(event.target.value); onConfig(node.id, 'presetCategory', event.target.value); }}><option value="favorites">常用收藏</option>{videoPromptCategories.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}</select></label>
      <label><span>搜索预设</span><span className="search-field"><Search size={13} /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="输入动作、情绪或镜头" /></span></label>
      <label><span>选择预设</span><select value={selected?.id ?? ''} onChange={(event) => { const preset = videoPromptPresets.find((item) => item.id === event.target.value); if (preset) applyPreset(preset); }}><option value="">请选择</option>{filtered.map((preset) => <option key={preset.id} value={preset.id}>{preset.label}</option>)}</select></label>
      <button className={selected && favorites.includes(selected.id) ? 'preset-favorite active' : 'preset-favorite'} disabled={!selected} onClick={() => {
        if (!selected) return;
        saveFavorites(favorites.includes(selected.id) ? favorites.filter((id) => id !== selected.id) : [...favorites, selected.id]);
      }} type="button"><Heart size={14} fill="currentColor" />常用</button>
      <button disabled={!selected} onClick={() => selected && applyPreset(selected)} type="button">套用预设</button>
    </div>
    {selected && <p className="preset-note">{selected.label}：{selected.action} · {outputModeOptions.find((item) => item.value === selected.outputMode)?.label}</p>}
  </section>;
}

function NodeFields({ node, referenceImages, sourceVideos, motionAssets, providerSettings, onConfig, onUploadImage, onUploadVideo }: WorkflowInspectorProps) {
  const set = (key: string, next: WorkflowConfigValue) => onConfig(node!.id, key, next);
  if (!node) return null;

  switch (node.data.kind) {
    case 'person-tags':
      return <>
        <label><span>镜头类型</span><select value={String(value(node, 'shotType'))} onChange={(e) => set('shotType', e.target.value)}><option value="face">面部特写</option><option value="portrait">头像</option><option value="half_body">半身像</option><option value="full_body">全身像</option></select></label>
        <label><span>年龄</span><select value={String(value(node, 'ageGroup'))} onChange={(e) => set('ageGroup', e.target.value)}>{['10岁','15岁','20岁','25岁','30岁','35岁','40岁','50岁','60岁','70岁'].map(item => <option key={item}>{item}</option>)}</select></label>
        <label><span>性别</span><select value={String(value(node, 'gender'))} onChange={(e) => set('gender', e.target.value)}>{['女性','男性','中性气质'].map(item => <option key={item}>{item}</option>)}</select></label>
        <label><span>族裔</span><select value={String(value(node, 'ethnicity'))} onChange={(e) => set('ethnicity', e.target.value)}>{['东亚','东南亚','南亚','白人','黑人','拉丁裔','中东','混血'].map(item => <option key={item}>{item}</option>)}</select></label>
        <label><span>肤色</span><select value={String(value(node, 'skinTone'))} onChange={(e) => set('skinTone', e.target.value)}>{['冷白皮','自然浅肤','自然中肤','小麦肤','深棕肤','深黑肤','雀斑自然肤'].map(item => <option key={item}>{item}</option>)}</select></label>
        <label><span>发型</span><select value={String(value(node, 'hairStyle'))} onChange={(e) => set('hairStyle', e.target.value)}>{['短直发','齐肩发','中长直发','长直发','自然卷发','波浪卷发','马尾','盘发','寸头','光头','齐刘海'].map(item => <option key={item}>{item}</option>)}</select></label>
        <label><span>发色</span><select value={String(value(node, 'hairColor'))} onChange={(e) => set('hairColor', e.target.value)}>{['黑色','深棕色','浅棕色','金色','红棕色','灰白色','银白色'].map(item => <option key={item}>{item}</option>)}</select></label>
        <label><span>脸型</span><select value={String(value(node, 'faceShape'))} onChange={(e) => set('faceShape', e.target.value)}>{['圆脸','鹅蛋脸','方脸','长脸','心形脸','高颧骨'].map(item => <option key={item}>{item}</option>)}</select></label>
        <label><span>体型</span><select value={String(value(node, 'bodyType'))} onChange={(e) => set('bodyType', e.target.value)}>{['纤细','标准','运动型','丰满','高挑','矮小','宽肩'].map(item => <option key={item}>{item}</option>)}</select></label>
        <label><span>画面风格</span><select value={String(value(node, 'style'))} onChange={(e) => set('style', e.target.value)}>{['写实棚拍','证件照参考','电影写实','自然生活照','虚幻数字人参考','游戏角色参考','时尚杂志棚拍'].map(item => <option key={item}>{item}</option>)}</select></label>
        <label><span>镜头</span><select value={String(value(node, 'camera'))} onChange={(e) => set('camera', e.target.value)}>{['正脸固定镜头','三分之二侧脸','正面胸像','正面半身','全身正面站姿','A 型自然站姿','T 型参考站姿'].map(item => <option key={item}>{item}</option>)}</select></label>
        <label><span>光照</span><select value={String(value(node, 'lighting'))} onChange={(e) => set('lighting', e.target.value)}>{['柔和棚灯','均匀证件照光','自然窗光','阴天柔光','三点布光','低对比柔光'].map(item => <option key={item}>{item}</option>)}</select></label>
        <label><span>服装</span><input value={String(value(node, 'clothing'))} onChange={(e) => set('clothing', e.target.value)} /></label>
        <label><span>背景</span><input value={String(value(node, 'background'))} onChange={(e) => set('background', e.target.value)} /></label>
      </>;
    case 'image-generator': {
      const model = getSelectedImageModel(String(value(node, 'modelName')));
      const safeQuality = normalizeImageSetting(String(value(node, 'quality')), model.qualities, model.defaultQuality);
      const safeResolution = normalizeImageSetting(String(value(node, 'resolution')), model.resolutions, model.defaultResolution);
      const safeRatio = normalizeImageSetting(String(value(node, 'ratio')), model.ratios.length ? model.ratios : imageRatioFallback, model.defaultRatio);
      return <>
        <label className="inspector-wide"><span>正向提示词</span><textarea rows={4} value={String(value(node, 'prompt'))} onChange={(e) => set('prompt', e.target.value)} /></label>
        <label className="inspector-wide"><span>排除内容</span><textarea rows={2} value={String(value(node, 'negativePrompt'))} onChange={(e) => set('negativePrompt', e.target.value)} /></label>
        <label><span>图片模型</span><select value={String(value(node, 'modelName'))} onChange={(e) => { const next = getSelectedImageModel(e.target.value); set('modelName', next.value); set('quality', next.defaultQuality); set('resolution', next.defaultResolution); set('ratio', next.defaultRatio); set('count', next.defaultCount); }}>{imageModelOptions.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}</select></label>
        <label><span>画面比例</span><select value={safeRatio} onChange={(e) => set('ratio', e.target.value)}>{model.ratios.map(item => <option key={item}>{item}</option>)}</select></label>
        <label><span>质量参数</span><select value={safeQuality} onChange={(e) => set('quality', e.target.value)}>{model.qualities.map(item => <option key={item}>{item}</option>)}</select></label>
        <label><span>输出分辨率</span><select value={safeResolution} onChange={(e) => set('resolution', e.target.value)}>{model.resolutions.map(item => <option key={item}>{item}</option>)}</select></label>
        <label><span>生成数量：{String(value(node, 'count'))} 张</span><input min={Math.min(...model.counts)} max={Math.max(...model.counts)} step={1} type="range" value={Number(value(node, 'count'))} onChange={(e) => set('count', Number(e.target.value))} /></label>
        <div className="model-hint"><strong>{model.state}</strong><span>{model.costHint}</span><small>{model.note}</small></div>
      </>;
    }
    case 'local-image':
    case 'image-assets':
      return <><AssetPicker type="image" node={node} referenceImages={referenceImages} sourceVideos={sourceVideos} motionAssets={motionAssets} onConfig={onConfig} /><label className="asset-import-control"><span><ImageIcon size={13} />导入本地图片</span><input type="file" accept="image/*" onChange={(e) => { const file = e.target.files?.[0]; if (file) onUploadImage(node.id, file); }} /></label></>;
    case 'image-crop':
      return <><label><span>裁切比例</span><select value={String(value(node, 'ratio'))} onChange={(e) => set('ratio', e.target.value)}>{['1:1','16:9','9:16','4:3','3:4'].map(item => <option key={item}>{item}</option>)}</select></label><label><span>图片质量：{String(value(node, 'quality'))}%</span><input type="range" min={70} max={100} value={Number(value(node, 'quality'))} onChange={(e) => set('quality', Number(e.target.value))} /></label></>;
    case 'video-prompt':
      return <><PromptPresetPicker node={node} onConfig={onConfig} /><label className="inspector-wide"><span>视频提示词</span><textarea rows={4} value={String(value(node, 'prompt'))} onChange={(e) => set('prompt', e.target.value)} /></label><label className="inspector-wide"><span>排除内容</span><textarea rows={2} value={String(value(node, 'negativePrompt'))} onChange={(e) => set('negativePrompt', e.target.value)} /></label><label><span>动作名称</span><input value={String(value(node, 'action'))} onChange={(e) => set('action', e.target.value)} /></label><label><span>表情</span><input value={String(value(node, 'expression'))} onChange={(e) => set('expression', e.target.value)} /></label><label><span>镜头</span><input value={String(value(node, 'camera'))} onChange={(e) => set('camera', e.target.value)} /></label><label><span>视频用途</span><select value={String(value(node, 'outputMode'))} onChange={(e) => set('outputMode', e.target.value)}>{outputModeOptions.map(item => <option key={item.value} value={item.value}>{item.label}</option>)}</select></label></>;
    case 'video-generator': {
      const provider = providerValue(String(value(node, 'provider')));
      const settingsModel = provider === 'jimeng' ? providerSettings?.jimeng.modelVersion : provider === 'libtv' ? providerSettings?.libtv.modelName : 'local-test';
      const baseModels = getModelOptions(provider);
      const modelValue = String(value(node, 'modelName') || settingsModel || baseModels[0]?.value);
      const modelOptions = baseModels.some((option) => option.value === modelValue) ? baseModels : [getCustomModelOption(modelValue), ...baseModels];
      const model = getSelectedModel(provider, modelValue);
      const safeResolution = normalizeResolutionForModel(String(value(node, 'resolution')), model);
      const safeDuration = clampDuration(Number(value(node, 'duration')), model);
      const providerRatios = provider === 'jimeng' ? ['跟随输入图片'] : ratioOptions;
      const safeRatio = providerRatios.includes(String(value(node, 'aspectRatio'))) ? String(value(node, 'aspectRatio')) : providerRatios[0];
      const syncModel = (nextProvider: VideoProviderId, nextModelValue: string) => {
        const nextModel = getSelectedModel(nextProvider, nextModelValue);
        set('provider', nextProvider);
        set('modelName', nextModel.value);
        set('resolution', nextModel.defaultResolution);
        set('duration', nextModel.duration.default);
        set('estimatedCost', getResolutionCost(nextModel, nextModel.defaultResolution));
        set('aspectRatio', nextProvider === 'jimeng' ? '跟随输入图片' : (providerSettings?.libtv.ratio || '1:1'));
      };
      return <>
        <label><span>生成平台</span><select value={provider} onChange={(e) => { const nextProvider = providerValue(e.target.value); const nextModel = nextProvider === 'jimeng' ? (providerSettings?.jimeng.modelVersion || 'seedance2.0mini') : nextProvider === 'libtv' ? (providerSettings?.libtv.modelName || 'Seedance 2.0 Mini') : 'local-test'; syncModel(nextProvider, nextModel); }}><option value="libtv">LibTV</option><option value="jimeng">即梦</option><option value="mock">测试模式</option></select></label>
        <label><span>视频模型</span><select value={modelValue} onChange={(e) => syncModel(provider, e.target.value)}>{modelOptions.map(option => <option key={option.value} value={option.value}>{option.label}{option.vip ? ' · 会员' : ''}</option>)}</select></label>
        <label><span>清晰度</span><select value={safeResolution} onChange={(e) => { const next = normalizeResolutionForModel(e.target.value, model); set('resolution', next); set('estimatedCost', getResolutionCost(model, next)); }}>{model.resolutions.map(item => <option key={item} value={item}>{getResolutionLabel(item)}</option>)}</select></label>
        <label><span>画面比例</span><select value={safeRatio} onChange={(e) => set('aspectRatio', e.target.value)} disabled={provider === 'jimeng'}>{providerRatios.map(item => <option key={item}>{item}</option>)}</select></label>
        <label><span>时长：{safeDuration} 秒</span><input min={model.duration.min} max={model.duration.max} step={1} type="range" value={safeDuration} onChange={(e) => set('duration', clampDuration(Number(e.target.value), model))} /></label>
        <label><span>视频用途</span><select value={String(value(node, 'outputMode'))} onChange={(e) => set('outputMode', e.target.value)}>{outputModeOptions.map(item => <option key={item.value} value={item.value}>{item.label}</option>)}</select></label>
        <label><span>随机种子</span><input value={String(value(node, 'seed'))} onChange={(e) => set('seed', e.target.value)} placeholder="可留空" /></label>
        <label><span>预计消耗</span><input value={String(value(node, 'estimatedCost'))} onChange={(e) => set('estimatedCost', e.target.value)} /></label>
        <div className="model-hint inspector-wide"><strong>{model.state}</strong><span>{getResolutionCost(model, safeResolution)} · {model.duration.min}-{model.duration.max} 秒</span><small>{model.note}</small></div>
      </>;
    }
    case 'local-video':
    case 'video-assets':
      return <><AssetPicker type="video" node={node} referenceImages={referenceImages} sourceVideos={sourceVideos} motionAssets={motionAssets} onConfig={onConfig} /><label className="asset-import-control"><span><FileVideo size={13} />导入本地视频</span><input type="file" accept="video/*,.mkv,.avi,.m4v" onChange={(e) => { const file = e.target.files?.[0]; if (file) onUploadVideo(node.id, file); }} /></label></>;
    case 'video-tags':
      return <><label><span>素材名称</span><input value={String(value(node, 'name'))} onChange={(e) => set('name', e.target.value)} /></label><label><span>动作名称</span><input value={String(value(node, 'actionName'))} onChange={(e) => set('actionName', e.target.value)} /></label><label><span>状态分类</span><input value={String(value(node, 'stateTag'))} onChange={(e) => set('stateTag', e.target.value)} placeholder="例如：思考、待机" /></label><label><span>动作类型</span><select value={String(value(node, 'actionCategory'))} onChange={(e) => set('actionCategory', e.target.value)}>{actionCategoryOptions.map(item => <option key={item.value} value={item.value}>{item.label}</option>)}</select></label><label><span>动作强度</span><select value={String(value(node, 'intensity'))} onChange={(e) => set('intensity', e.target.value)}><option value="low">低</option><option value="medium">中</option><option value="high">高</option></select></label><label><span>情绪</span><select value={String(value(node, 'emotion'))} onChange={(e) => { const emotion = emotionOptions.find(item => item.label === e.target.value); set('emotion', e.target.value); if (emotion) set('emotionColor', emotion.color); }}>{emotionOptions.map(item => <option key={item.label}>{item.label}</option>)}</select></label><label><span>标签颜色</span><input type="color" value={String(value(node, 'emotionColor'))} onChange={(e) => set('emotionColor', e.target.value)} /></label><label><span>用途标签</span><input value={String(value(node, 'usageTags'))} onChange={(e) => set('usageTags', e.target.value)} /></label><label className="inspector-check"><input type="checkbox" checked={Boolean(value(node, 'loopable'))} onChange={(e) => set('loopable', e.target.checked)} /><span>可循环衔接</span></label><label className="inspector-wide"><span>动作简介</span><textarea rows={2} value={String(value(node, 'notes'))} onChange={(e) => set('notes', e.target.value)} /></label></>;
    case 'face-blend':
      return <div className="inspector-choice-grid inspector-wide"><button className={value(node, 'faceMotionMode') === 'face_only' ? 'active' : ''} onClick={() => set('faceMotionMode', 'face_only')} type="button"><strong>仅面部，锁定头颈</strong><span>只导出表情、眼睛和嘴部变化，脖子以上接缝更稳。</span></button><button className={value(node, 'faceMotionMode') === 'face_with_neck' ? 'active' : ''} onClick={() => set('faceMotionMode', 'face_with_neck')} type="button"><strong>面部 + 头颈运动</strong><span>保留转头、低头、抬头等头颈动作。</span></button></div>;
    case 'ue-conversion':
      return <><label><span>转换范围</span><select value={String(value(node, 'mode'))} onChange={(e) => set('mode', e.target.value)}><option value="face">仅面部</option><option value="body">仅身体</option><option value="face_and_body">面部 + 身体</option></select></label><label><span>人物身高：{String(value(node, 'bodyHeight'))} 厘米</span><input type="range" min={120} max={220} value={Number(value(node, 'bodyHeight'))} onChange={(e) => set('bodyHeight', Number(e.target.value))} /></label><label className="inspector-check"><input type="checkbox" checked={Boolean(value(node, 'enableFootLocking'))} onChange={(e) => set('enableFootLocking', e.target.checked)} /><span>减少脚底滑动</span></label><label><span>中文动作名</span><input value={String(value(node, 'actionName'))} onChange={(e) => set('actionName', e.target.value)} /></label><label><span>英文动作名</span><input value={String(value(node, 'actionEnglishName'))} onChange={(e) => set('actionEnglishName', e.target.value)} /></label><label className="inspector-wide"><span>动作简介</span><textarea rows={3} value={String(value(node, 'actionDescription'))} onChange={(e) => set('actionDescription', e.target.value)} /></label></>;
    case 'motion-output':
      return <><p className="inspector-note inspector-wide">转换完成后会自动查找对应动作资产，并显示预览视频和 FBX 下载入口。</p><label className="inspector-check"><input type="checkbox" checked={Boolean(value(node, 'autoOpen'))} onChange={(e) => set('autoOpen', e.target.checked)} /><span>完成后保持节点选中</span></label></>;
    case 'motion-assets':
      return <AssetPicker type="motion" node={node} referenceImages={referenceImages} sourceVideos={sourceVideos} motionAssets={motionAssets} onConfig={onConfig} />;
  }
}

export function WorkflowInspector(props: WorkflowInspectorProps) {
  const { node, referenceImages, sourceVideos, motionAssets, onText, onRun, onDelete } = props;
  const [folderMessage, setFolderMessage] = useState('');
  const configuredMotionId = node && node.data.kind === 'motion-assets' ? String(value(node, 'assetId')) : '';
  const outputAsset = node
    ? motionAssets.find((asset) => asset.id === node.data.result?.id || asset.id === configuredMotionId || asset.sourceConversionId === node.data.result?.jobId)
      ?? (node.data.kind === 'motion-assets' ? motionAssets[0] : undefined)
    : undefined;
  async function openOutputFolder() {
    if (!outputAsset) return;
    setFolderMessage('正在打开本地目录...');
    try {
      await openMotionAssetFolder(outputAsset.id);
      setFolderMessage('已打开骨骼所在目录。');
    } catch (error) {
      setFolderMessage(error instanceof Error ? error.message : String(error));
    }
  }
  return <aside className="workflow-inspector">
    <div className="workflow-inspector-header"><div className="workflow-side-title"><strong>节点设置</strong><small>{node ? node.data.category : '选择一个节点'}</small></div>{node && <div className="inspector-header-actions"><button className="primary-button" disabled={node.data.runState === 'running'} onClick={() => onRun(node.id)} type="button"><Play size={14} fill="currentColor" />运行</button><button className="danger-button" onClick={() => onDelete(node.id)} type="button" title="删除节点"><Trash2 size={14} /></button></div>}</div>
    {node ? <div className="workflow-inspector-scroll">
      <div className="inspector-status"><span className={`state-${node.data.runState}`}>{runStateLabels[node.data.runState]}</span><strong>{node.data.progress}%</strong></div>
      {node.data.error && <p className="inspector-error">{node.data.error}</p>}
      <div className="inspector-main-grid">
        <MediaPreview node={node} referenceImages={referenceImages} sourceVideos={sourceVideos} motionAssets={motionAssets} />
        <details className="inspector-section" open><summary>主要参数</summary><div className="inspector-fields-grid"><NodeFields {...props} /></div></details>
        <details className="inspector-section inspector-meta-section" open><summary>节点说明与名称</summary><div className="inspector-fields-grid"><label><span>节点名称</span><input value={node.data.label} onChange={(e) => onText(node.id, 'label', e.target.value)} /></label><label className="inspector-wide"><span>功能说明</span><textarea rows={6} value={node.data.description} onChange={(e) => onText(node.id, 'description', e.target.value)} /></label><div className="workflow-data-info inspector-wide"><span>接收数据</span><strong>{node.data.inputTypes.length ? node.data.inputTypes.map(type => dataTypeLabels[type]).join('、') : '无需输入'}</strong><span>输出数据</span><strong>{node.data.outputType ? dataTypeLabels[node.data.outputType] : '没有输出'}</strong></div></div></details>
      </div>
      {outputAsset && <div className="inspector-output-links"><button onClick={() => void openOutputFolder()} type="button">打开本地资源</button><a href={outputAsset.fileUrl} download={outputAsset.fileName}>下载骨骼文件</a>{outputAsset.previewVideoUrl && <a href={outputAsset.previewVideoUrl} target="_blank" rel="noreferrer">打开预览视频</a>}{folderMessage && <span>{folderMessage}</span>}</div>}
    </div> : <div className="workflow-inspector-empty"><strong>选择节点进行设置</strong><p>这里会显示完整参数、媒体预览、运行状态和输出文件，不需要返回标准工作台。</p></div>}
  </aside>;
}
