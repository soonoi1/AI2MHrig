import { Handle, Position, type NodeProps } from '@xyflow/react';
import { AlertCircle, Check, Clock3, Play, RotateCw } from 'lucide-react';
import { dataTypeLabels, runStateLabels, type WorkflowConfigValue, type WorkflowDataType, type WorkflowNode } from './workflowTypes';

function configValue(data: WorkflowNode['data'], key: string) {
  return data.config[key];
}

function QuickControl({ nodeId, data }: { nodeId: string; data: WorkflowNode['data'] }) {
  const update = (key: string, value: WorkflowConfigValue) => data.onQuickConfig?.(nodeId, key, value);

  switch (data.kind) {
    case 'person-tags':
      return <div className="node-quick-row nodrag"><select value={String(configValue(data, 'ageGroup'))} onChange={(event) => update('ageGroup', event.target.value)}><option>15岁</option><option>20岁</option><option>25岁</option><option>30岁</option><option>40岁</option><option>60岁</option></select><select value={String(configValue(data, 'gender'))} onChange={(event) => update('gender', event.target.value)}><option>女性</option><option>男性</option><option>中性</option></select></div>;
    case 'image-generator':
      return <label className="node-slider nodrag"><span>数量 {String(configValue(data, 'count'))}</span><input min={1} max={4} step={1} type="range" value={Number(configValue(data, 'count'))} onChange={(event) => update('count', Number(event.target.value))} /></label>;
    case 'local-image':
    case 'image-assets':
      return <div className="node-quick-row nodrag"><span>现有图片</span><span className="node-asset-hint">从下方设置</span></div>;
    case 'image-crop':
      return <div className="node-quick-row nodrag"><span>目标比例</span><select value={String(configValue(data, 'ratio'))} onChange={(event) => update('ratio', event.target.value)}><option>1:1</option><option>16:9</option><option>9:16</option><option>4:3</option><option>3:4</option></select></div>;
    case 'video-prompt':
      return <input className="node-quick-input nodrag" value={String(configValue(data, 'action'))} onChange={(event) => update('action', event.target.value)} aria-label="动作要求" />;
    case 'video-generator':
      return <label className="node-slider nodrag"><span>时长 {String(configValue(data, 'duration'))} 秒</span><input min={4} max={15} step={1} type="range" value={Number(configValue(data, 'duration'))} onChange={(event) => update('duration', Number(event.target.value))} /></label>;
    case 'local-video':
    case 'video-assets':
      return <div className="node-quick-row nodrag"><span>现有视频</span><span className="node-asset-hint">从下方设置</span></div>;
    case 'video-tags':
      return <div className="node-quick-row nodrag"><span>动作强度</span><select value={String(configValue(data, 'intensity'))} onChange={(event) => update('intensity', event.target.value)}><option value="low">低</option><option value="medium">中</option><option value="high">高</option></select></div>;
    case 'face-blend':
      return <select className="node-wide-select nodrag" value={String(configValue(data, 'faceMotionMode'))} onChange={(event) => update('faceMotionMode', event.target.value)}><option value="face_only">仅面部，锁定头颈</option><option value="face_with_neck">面部 + 头颈运动</option></select>;
    case 'ue-conversion':
      return <select className="node-wide-select nodrag" value={String(configValue(data, 'mode'))} onChange={(event) => update('mode', event.target.value)}><option value="face">仅面部</option><option value="body">仅身体</option><option value="face_and_body">面部 + 身体</option></select>;
    case 'motion-output':
      return <label className="node-check nodrag"><input type="checkbox" checked={Boolean(configValue(data, 'autoOpen'))} onChange={(event) => update('autoOpen', event.target.checked)} /><span>完成后保持选中</span></label>;
    case 'motion-assets':
      return <div className="node-quick-row nodrag"><span>现有骨骼</span><span className="node-asset-hint">从下方设置</span></div>;
    default:
      return null;
  }
}

function StateIcon({ state }: { state: WorkflowNode['data']['runState'] }) {
  if (state === 'running') return <RotateCw size={12} className="spin" />;
  if (state === 'success' || state === 'skipped') return <Check size={12} />;
  if (state === 'error') return <AlertCircle size={12} />;
  return <Clock3 size={12} />;
}

const portColors: Record<WorkflowDataType, string> = {
  image: '#38bdf8',
  video: '#60a5fa',
  prompt: '#facc15',
  blend: '#f472b6',
  motion: '#22c55e',
  config: '#facc15'
};

function InputHandles({ inputTypes }: { inputTypes: WorkflowDataType[] }) {
  return <>
    {inputTypes.map((type, index) => {
      const top = `${Math.round(((index + 1) / (inputTypes.length + 1)) * 100)}%`;
      return (
        <Handle
          className="workflow-handle input"
          id={`in-${type}`}
          key={type}
          position={Position.Left}
          style={{ top, background: portColors[type] }}
          title={`${dataTypeLabels[type]}输入`}
          type="target"
        />
      );
    })}
  </>;
}

export function WorkflowNodeCard({ id, data, selected }: NodeProps<WorkflowNode>) {
  const preview = data.result?.url ? data.result : data.assetPreview;
  const hasMedia = Boolean(preview?.url && (preview.previewKind === 'image' || preview.previewKind === 'video'));
  function playPreview(event: React.MouseEvent<HTMLDivElement>) {
    void event.currentTarget.querySelector('video')?.play().catch(() => undefined);
  }
  function pausePreview(event: React.MouseEvent<HTMLDivElement>) {
    const video = event.currentTarget.querySelector('video');
    if (video) {
      video.pause();
      video.currentTime = 0;
    }
  }
  return (
    <article className={`workflow-node kind-${data.kind} tone-${data.tone ?? 'asset'} state-${data.runState}${selected ? ' selected' : ''}`} style={{ '--node-accent': data.accent } as React.CSSProperties}>
      {data.inputTypes.length > 0 && <InputHandles inputTypes={data.inputTypes} />}
      <div className="workflow-node-heading">
        <span>{data.category}</span>
        <i />
      </div>
      <strong>{data.label}</strong>
      {hasMedia && (
        <div className="workflow-node-media nodrag" onMouseEnter={playPreview} onMouseLeave={pausePreview}>
          {preview?.previewKind === 'image' ? <img src={preview.url} alt={preview.name} /> : <video src={preview?.url} controls muted loop playsInline preload="metadata" />}
        </div>
      )}
      {!hasMedia && <p>{data.description}</p>}
      <QuickControl nodeId={id} data={data} />
      <div className="workflow-node-run-row nodrag">
        <span className={`node-state state-${data.runState}`}><StateIcon state={data.runState} />{runStateLabels[data.runState]}</span>
        <button disabled={data.runState === 'running'} onClick={() => data.onRun?.(id)} type="button" title="运行到当前节点"><Play size={13} fill="currentColor" />运行</button>
      </div>
      <div className="node-progress" aria-label={`运行进度 ${data.progress}%`}><i style={{ width: `${data.progress}%` }} /></div>
      {data.error && <div className="node-error" title={data.error}>{data.error}</div>}
      {data.outputType && <Handle className="workflow-handle output" id={`out-${data.outputType}`} position={Position.Right} style={{ background: portColors[data.outputType] }} title={`${dataTypeLabels[data.outputType]}输出`} type="source" />}
    </article>
  );
}
