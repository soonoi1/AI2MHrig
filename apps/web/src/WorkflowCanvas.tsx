import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import dagre from '@dagrejs/dagre';
import {
  addEdge,
  applyEdgeChanges,
  applyNodeChanges,
  Background,
  BackgroundVariant,
  Controls,
  MarkerType,
  MiniMap,
  Panel,
  ReactFlow,
  type Connection,
  type Edge,
  type EdgeChange,
  type NodeChange
} from '@xyflow/react';
import { ClipboardPaste, Copy, LayoutGrid, Play, Redo2, RotateCcw, Save, Square, Undo2 } from 'lucide-react';
import type {
  ConversionJob,
  CreateJobRequest,
  GenerateReferenceImagesRequest,
  JobRecord,
  MotionAsset,
  ProviderSettings,
  ReferenceImageAsset,
  SourceVideoAsset,
  SourceVideoMetadataInput
} from '@ai2mhrig/shared';
import {
  createConversion,
  createJob,
  generateReferenceImages,
  getConversionJob,
  getJob,
  getProviderSettings,
  listMotionAssets,
  listReferenceImages,
  listSourceVideos,
  uploadReferenceImage,
  uploadSourceVideo,
  updateSourceVideo
} from './api';
import { WorkflowNodeCard } from './WorkflowNodeCard';
import { WorkflowInspector } from './WorkflowInspector';
import {
  createMainWorkflow,
  createWorkflowNode,
  nodeTemplates,
  type WorkflowConfigValue,
  type WorkflowDataType,
  type WorkflowMetrics,
  type WorkflowNode,
  type WorkflowResult,
  type WorkflowSnapshot
} from './workflowTypes';
import '@xyflow/react/dist/style.css';
import './workflow.css';

const STORAGE_KEY = 'ai2mhrig-node-workflow-v3';
const nodeWidth = 284;
const nodeHeight = 238;

interface RuntimeOutput {
  file?: File;
  referenceImage?: ReferenceImageAsset;
  sourceVideo?: SourceVideoAsset;
  videoJob?: JobRecord;
  conversionJob?: ConversionJob;
  motionAsset?: MotionAsset;
}

interface ClipboardSnapshot {
  nodes: WorkflowNode[];
  edges: Edge[];
}

function cloneSnapshot(snapshot: WorkflowSnapshot): WorkflowSnapshot {
  return JSON.parse(JSON.stringify(snapshot)) as WorkflowSnapshot;
}

function hydrateNodes(nodes: WorkflowNode[]) {
  return nodes.map((node) => {
    const template = nodeTemplates.find((item) => item.kind === node.data.kind);
    if (!template) return node;
    const staleBlobResult = node.data.result?.url?.startsWith('blob:');
    return {
      ...node,
      data: {
        ...template,
        ...node.data,
        category: template.category,
        accent: template.accent,
        tone: template.tone,
        inputTypes: template.inputTypes,
        outputType: template.outputType,
        metricKey: template.metricKey,
        config: { ...template.config, ...node.data.config },
        runState: staleBlobResult ? 'stale' : node.data.runState,
        progress: staleBlobResult ? 0 : node.data.progress,
        cacheKey: staleBlobResult ? undefined : node.data.cacheKey,
        result: staleBlobResult ? undefined : node.data.result
      }
    };
  });
}

function hydrateEdges(edges: Edge[], nodes: WorkflowNode[]) {
  return edges.map((edge) => {
    const source = nodes.find((node) => node.id === edge.source);
    const target = nodes.find((node) => node.id === edge.target);
    const sourceType = source?.data.outputType;
    const targetType = sourceType && target?.data.inputTypes.includes(sourceType) ? sourceType : target?.data.inputTypes[0];
    return {
      ...edge,
      type: edge.type || 'smoothstep',
      sourceHandle: edge.sourceHandle ?? (sourceType ? `out-${sourceType}` : undefined),
      targetHandle: edge.targetHandle ?? (targetType ? `in-${targetType}` : undefined),
      markerEnd: edge.markerEnd ?? { type: MarkerType.ArrowClosed },
      style: edge.style ?? { stroke: '#4b6478', strokeWidth: 2 }
    };
  });
}

function loadWorkflow(): WorkflowSnapshot {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return createMainWorkflow();
    const parsed = JSON.parse(raw) as WorkflowSnapshot;
    if (!Array.isArray(parsed.nodes) || !Array.isArray(parsed.edges)) return createMainWorkflow();
    const nodes = hydrateNodes(parsed.nodes);
    return { nodes, edges: hydrateEdges(parsed.edges, nodes) };
  } catch {
    return createMainWorkflow();
  }
}

function layoutWorkflow(nodes: WorkflowNode[], edges: Edge[]) {
  const graph = new dagre.graphlib.Graph().setDefaultEdgeLabel(() => ({}));
  graph.setGraph({ rankdir: 'LR', ranksep: 88, nodesep: 70, marginx: 30, marginy: 30 });
  nodes.forEach((node) => graph.setNode(node.id, { width: nodeWidth, height: nodeHeight }));
  edges.forEach((edge) => graph.setEdge(edge.source, edge.target));
  dagre.layout(graph);
  return nodes.map((node) => {
    const position = graph.node(node.id);
    return { ...node, position: { x: position.x - nodeWidth / 2, y: position.y - nodeHeight / 2 } };
  });
}

function delay(ms: number) {
  return new Promise<void>((resolve) => window.setTimeout(resolve, ms));
}

function absoluteUrl(url?: string) {
  if (!url) return '';
  return url.startsWith('http://') || url.startsWith('https://') || url.startsWith('blob:') ? url : `${window.location.origin}${url}`;
}

async function urlToFile(url: string, name: string) {
  const response = await fetch(absoluteUrl(url));
  if (!response.ok) throw new Error('无法读取上游图片文件。');
  const blob = await response.blob();
  return new File([blob], name, { type: blob.type || 'image/png' });
}

async function cropImage(file: File, ratioText: string, quality: number) {
  const ratios: Record<string, number> = { '1:1': 1, '16:9': 16 / 9, '9:16': 9 / 16, '4:3': 4 / 3, '3:4': 3 / 4 };
  const targetRatio = ratios[ratioText] ?? 1;
  const image = new Image();
  const sourceUrl = URL.createObjectURL(file);
  image.src = sourceUrl;
  await new Promise<void>((resolve, reject) => {
    image.onload = () => resolve();
    image.onerror = () => reject(new Error('图片读取失败，无法裁切。'));
  });
  let width = image.naturalWidth;
  let height = image.naturalHeight;
  let x = 0;
  let y = 0;
  if (width / height > targetRatio) {
    const nextWidth = Math.round(height * targetRatio);
    x = Math.round((width - nextWidth) / 2);
    width = nextWidth;
  } else {
    const nextHeight = Math.round(width / targetRatio);
    y = Math.round((height - nextHeight) / 2);
    height = nextHeight;
  }
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('浏览器不支持图片裁切。');
  context.drawImage(image, x, y, width, height, 0, 0, width, height);
  URL.revokeObjectURL(sourceUrl);
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', Math.min(1, Math.max(0.7, quality / 100))));
  if (!blob) throw new Error('裁切图片生成失败。');
  return new File([blob], `节点裁切_${ratioText.replace(':', 'x')}.jpg`, { type: 'image/jpeg' });
}

function configString(node: WorkflowNode, key: string) {
  return String(node.data.config[key] ?? '');
}

function configNumber(node: WorkflowNode, key: string) {
  return Number(node.data.config[key] ?? 0);
}

function validImageQuality(modelName: string, quality: string) {
  if (modelName === 'Lib Image') {
    return ['low', 'medium', 'high'].includes(quality) ? quality : 'medium';
  }
  return ['1K', '2K', '4K'].includes(quality) ? quality : '2K';
}

export function WorkflowCanvas({
  metrics,
  referenceImages: externalReferenceImages,
  sourceVideos: externalSourceVideos,
  motionAssets: externalMotionAssets,
  providerSettings: externalProviderSettings,
  onDataChanged
}: {
  metrics: WorkflowMetrics;
  referenceImages: ReferenceImageAsset[];
  sourceVideos: SourceVideoAsset[];
  motionAssets: MotionAsset[];
  providerSettings: ProviderSettings | null;
  onDataChanged: () => void | Promise<void>;
}) {
  const initial = useMemo(loadWorkflow, []);
  const [nodes, setNodes] = useState<WorkflowNode[]>(initial.nodes);
  const [edges, setEdges] = useState<Edge[]>(initial.edges);
  const [search, setSearch] = useState('');
  const [message, setMessage] = useState('节点版可以直接设置参数并运行完整流程。');
  const [running, setRunning] = useState(false);
  const [referenceImages, setReferenceImages] = useState<ReferenceImageAsset[]>(externalReferenceImages);
  const [sourceVideos, setSourceVideos] = useState<SourceVideoAsset[]>(externalSourceVideos);
  const [motionAssets, setMotionAssets] = useState<MotionAsset[]>(externalMotionAssets);
  const [providerSettings, setProviderSettings] = useState<ProviderSettings | null>(externalProviderSettings);
  const [inspectorHeight, setInspectorHeight] = useState(340);
  const nodesRef = useRef(nodes);
  const edgesRef = useRef(edges);
  const runtimeOutputs = useRef(new Map<string, RuntimeOutput>());
  const historyRef = useRef<WorkflowSnapshot[]>([]);
  const futureRef = useRef<WorkflowSnapshot[]>([]);
  const clipboardRef = useRef<ClipboardSnapshot | null>(null);
  const runTokenRef = useRef(0);
  const selectedNode = nodes.find((node) => node.selected);
  const nodeTypes = useMemo(() => ({ workflow: WorkflowNodeCard }), []);

  useEffect(() => { nodesRef.current = nodes; }, [nodes]);
  useEffect(() => { edgesRef.current = edges; }, [edges]);
  useEffect(() => { setReferenceImages(externalReferenceImages); }, [externalReferenceImages]);
  useEffect(() => { setSourceVideos(externalSourceVideos); }, [externalSourceVideos]);
  useEffect(() => { setMotionAssets(externalMotionAssets); }, [externalMotionAssets]);
  useEffect(() => { setProviderSettings(externalProviderSettings); }, [externalProviderSettings]);
  useEffect(() => { void refreshResources(); }, []);

  async function refreshResources() {
    const [images, videos, motions, settings] = await Promise.all([
      listReferenceImages(), listSourceVideos(), listMotionAssets(), getProviderSettings()
    ]);
    setReferenceImages(images);
    setSourceVideos(videos);
    setMotionAssets(motions);
    setProviderSettings(settings);
  }

  async function uploadImageForNode(nodeId: string, file: File) {
    try {
      setMessage('正在把本地图片导入人物镜头图库。');
      const asset = await uploadReferenceImage(file, {
        name: file.name.replace(/\.[^.]+$/, ''), shotType: 'portrait', ageGroup: '未设置', gender: '未设置', ethnicity: '未设置',
        skinTone: '未设置', hairStyle: '未设置', hairColor: '未设置', faceShape: '未设置', bodyType: '未设置',
        style: '本地导入', camera: '未设置', lighting: '未设置', clothing: '未设置', background: '未设置',
        tags: ['节点工作流'], usageTags: ['视频驱动参考图'], status: 'ready'
      });
      setReferenceImages((current) => [asset, ...current.filter((item) => item.id !== asset.id)]);
      updateConfig(nodeId, 'assetId', asset.id);
      setMessage(`已导入图片“${asset.name}”。`);
      await onDataChanged();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : String(error));
    }
  }

  async function uploadVideoForNode(nodeId: string, file: File) {
    try {
      setMessage('正在把本地视频导入源视频素材库。');
      const asset = await uploadSourceVideo(file, {
        name: file.name.replace(/\.[^.]+$/, ''), actionName: file.name.replace(/\.[^.]+$/, ''), actionCategory: 'unknown',
        tags: ['节点工作流'], emotion: '中性', emotionColor: '#38bdf8', intensity: 'medium',
        usageTags: ['数字人驱动'], loopable: false, notes: '通过节点工作流导入。', status: 'ready'
      });
      setSourceVideos((current) => [asset, ...current.filter((item) => item.id !== asset.id)]);
      updateConfig(nodeId, 'assetId', asset.id);
      setMessage(`已导入视频“${asset.name}”。`);
      await onDataChanged();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : String(error));
    }
  }

  function snapshot(): WorkflowSnapshot {
    return cloneSnapshot({ nodes: nodesRef.current, edges: edgesRef.current });
  }

  function remember() {
    historyRef.current = [...historyRef.current.slice(-79), snapshot()];
    futureRef.current = [];
  }

  function applySnapshot(next: WorkflowSnapshot) {
    setNodes(next.nodes);
    setEdges(next.edges);
  }

  function undo() {
    const previous = historyRef.current.pop();
    if (!previous) return;
    futureRef.current.push(snapshot());
    applySnapshot(previous);
    setMessage('已撤销上一步操作。');
  }

  function redo() {
    const next = futureRef.current.pop();
    if (!next) return;
    historyRef.current.push(snapshot());
    applySnapshot(next);
    setMessage('已重做上一步操作。');
  }

  function descendantsOf(nodeId: string) {
    const found = new Set<string>();
    const visit = (id: string) => {
      edgesRef.current.filter((edge) => edge.source === id).forEach((edge) => {
        if (!found.has(edge.target)) {
          found.add(edge.target);
          visit(edge.target);
        }
      });
    };
    visit(nodeId);
    return found;
  }

  function invalidateFrom(nodeId: string) {
    const affected = descendantsOf(nodeId);
    affected.add(nodeId);
    setNodes((current) => current.map((node) => affected.has(node.id)
      ? { ...node, data: { ...node.data, runState: node.data.result ? 'stale' : 'idle', progress: 0, cacheKey: undefined, error: undefined } }
      : node));
  }

  function updateConfig(nodeId: string, key: string, value: WorkflowConfigValue) {
    remember();
    setNodes((current) => current.map((node) => node.id === nodeId
      ? { ...node, data: { ...node.data, config: { ...node.data.config, [key]: value }, runState: node.data.result ? 'stale' : 'idle', progress: 0, cacheKey: undefined, error: undefined } }
      : node));
    window.setTimeout(() => invalidateFrom(nodeId), 0);
  }

  function updateNodeText(nodeId: string, key: 'label' | 'description', value: string) {
    remember();
    setNodes((current) => current.map((node) => node.id === nodeId ? { ...node, data: { ...node.data, [key]: value } } : node));
  }

  function assetPreviewFor(node: WorkflowNode): WorkflowResult | undefined {
    const assetId = configString(node, 'assetId');
    if (node.data.kind === 'local-image' || node.data.kind === 'image-assets') {
      const asset = referenceImages.find((item) => item.id === assetId) ?? referenceImages[0];
      return asset ? { type: 'image', id: asset.id, name: asset.name, url: asset.imageUrl, previewKind: 'image' } : undefined;
    }
    if (node.data.kind === 'local-video' || node.data.kind === 'video-assets') {
      const asset = sourceVideos.find((item) => item.id === assetId) ?? sourceVideos[0];
      return asset ? { type: 'video', id: asset.id, sourceId: asset.id, name: asset.name, url: asset.videoUrl, previewKind: 'video' } : undefined;
    }
    if (node.data.kind === 'motion-assets') {
      const asset = motionAssets.find((item) => item.id === assetId) ?? motionAssets[0];
      return asset ? { type: 'motion', id: asset.id, name: asset.name, url: asset.previewVideoUrl, previewKind: asset.previewVideoUrl ? 'video' : 'motion' } : undefined;
    }
    return undefined;
  }

  const displayedNodes = useMemo(() => nodes.map((node) => ({
    ...node,
    data: {
      ...node.data,
      assetPreview: assetPreviewFor(node),
      assetCount: node.data.metricKey ? metrics[node.data.metricKey] : undefined,
      onRun: (nodeId: string) => void runToNode(nodeId),
      onQuickConfig: updateConfig
    }
  })), [metrics, motionAssets, nodes, referenceImages, sourceVideos]);

  function startInspectorResize(event: React.PointerEvent<HTMLDivElement>) {
    event.preventDefault();
    const startY = event.clientY;
    const startHeight = inspectorHeight;
    const resize = (moveEvent: PointerEvent) => setInspectorHeight(Math.max(200, Math.min(560, startHeight - (moveEvent.clientY - startY))));
    const stop = () => {
      window.removeEventListener('pointermove', resize);
      window.removeEventListener('pointerup', stop);
    };
    window.addEventListener('pointermove', resize);
    window.addEventListener('pointerup', stop);
  }

  const isValidConnection = useCallback((connection: Edge | Connection) => {
    const source = nodesRef.current.find((node) => node.id === connection.source);
    const target = nodesRef.current.find((node) => node.id === connection.target);
    if (!source?.data.outputType || !target || source.id === target.id) return false;
    const sourceHandle = connection.sourceHandle ?? `out-${source.data.outputType}`;
    const targetHandle = connection.targetHandle ?? `in-${source.data.outputType}`;
    const targetType = targetHandle.replace(/^in-/, '') as WorkflowDataType;
    const sourceType = sourceHandle.replace(/^out-/, '') as WorkflowDataType;
    if (sourceType !== source.data.outputType || targetType !== source.data.outputType) return false;
    if (!target.data.inputTypes.includes(targetType)) return false;
    return !edgesRef.current.some((edge) =>
      (edge.target === target.id && (edge.targetHandle ?? `in-${targetType}`) === targetHandle) ||
      (edge.source === source.id && (edge.sourceHandle ?? `out-${sourceType}`) === sourceHandle)
    );
  }, []);

  function handleNodesChange(changes: NodeChange<WorkflowNode>[]) {
    if (changes.some((change) => change.type === 'remove' || (change.type === 'position' && change.dragging === false))) remember();
    setNodes((current) => applyNodeChanges(changes, current));
  }

  function handleEdgesChange(changes: EdgeChange[]) {
    if (changes.some((change) => change.type === 'remove')) remember();
    setEdges((current) => applyEdgeChanges(changes, current));
  }

  function handleConnect(connection: Connection) {
    remember();
    const source = nodesRef.current.find((node) => node.id === connection.source);
    const color = source?.data.accent ?? '#4b6478';
    setEdges((current) => addEdge({ ...connection, type: 'smoothstep', markerEnd: { type: MarkerType.ArrowClosed }, style: { stroke: color, strokeWidth: 2 } }, current));
    if (connection.target) invalidateFrom(connection.target);
  }

  function saveWorkflow() {
    const cleanNodes = nodes.map((node) => ({ ...node, data: { ...node.data, onRun: undefined, onQuickConfig: undefined } }));
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify({ nodes: cleanNodes, edges }));
    setMessage(`已保存 ${nodes.length} 个节点和 ${edges.length} 条连线。`);
  }

  function restoreMainWorkflow() {
    remember();
    const workflow = createMainWorkflow();
    runtimeOutputs.current.clear();
    applySnapshot(workflow);
    setMessage('已经恢复完整的默认工作流程。');
  }

  function autoLayout() {
    remember();
    setNodes((current) => layoutWorkflow(current, edges));
    setMessage('节点已经按执行顺序自动排列。');
  }

  function addTemplateNode(kind: Parameters<typeof createWorkflowNode>[0]) {
    remember();
    const id = `${kind}-${Date.now().toString(36)}`;
    setNodes((current) => [...current.map((node) => ({ ...node, selected: false })), { ...createWorkflowNode(kind, id, { x: 120 + current.length * 28, y: 140 + current.length * 20 }), selected: true }]);
  }

  function deleteNode(nodeId: string) {
    remember();
    setNodes((current) => current.filter((node) => node.id !== nodeId));
    setEdges((current) => current.filter((edge) => edge.source !== nodeId && edge.target !== nodeId));
    runtimeOutputs.current.delete(nodeId);
  }

  function copySelection() {
    const selected = nodesRef.current.filter((node) => node.selected);
    if (!selected.length) return;
    const ids = new Set(selected.map((node) => node.id));
    clipboardRef.current = cloneSnapshot({ nodes: selected, edges: edgesRef.current.filter((edge) => ids.has(edge.source) && ids.has(edge.target)) });
    setMessage(`已复制 ${selected.length} 个节点。`);
  }

  function pasteSelection() {
    const copied = clipboardRef.current;
    if (!copied) return;
    remember();
    const stamp = Date.now().toString(36);
    const idMap = new Map(copied.nodes.map((node, index) => [node.id, `${node.data.kind}-${stamp}-${index}`]));
    const pastedNodes = copied.nodes.map((node) => ({ ...node, id: idMap.get(node.id)!, selected: true, position: { x: node.position.x + 48, y: node.position.y + 48 }, data: { ...node.data, runState: 'idle' as const, progress: 0, cacheKey: undefined, result: undefined } }));
    const pastedEdges = copied.edges.map((edge, index) => ({ ...edge, id: `edge-${stamp}-${index}`, source: idMap.get(edge.source)!, target: idMap.get(edge.target)! }));
    setNodes((current) => [...current.map((node) => ({ ...node, selected: false })), ...pastedNodes]);
    setEdges((current) => [...current, ...pastedEdges]);
    setMessage(`已粘贴 ${pastedNodes.length} 个节点。`);
  }

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const editing = target?.matches('input, textarea, select, [contenteditable="true"]');
      if (editing) return;
      const command = event.ctrlKey || event.metaKey;
      if (command && event.key.toLowerCase() === 'z') { event.preventDefault(); event.shiftKey ? redo() : undo(); }
      if (command && event.key.toLowerCase() === 'y') { event.preventDefault(); redo(); }
      if (command && event.key.toLowerCase() === 'c') { event.preventDefault(); copySelection(); }
      if (command && event.key.toLowerCase() === 'v') { event.preventDefault(); pasteSelection(); }
      if (command && event.key.toLowerCase() === 'd') { event.preventDefault(); copySelection(); pasteSelection(); }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  });

  function dependencyOrder(targetId: string) {
    const ordered: string[] = [];
    const visiting = new Set<string>();
    const visited = new Set<string>();
    const visit = (id: string) => {
      if (visiting.has(id)) throw new Error('流程中存在循环连线，请先删除循环。');
      if (visited.has(id)) return;
      visiting.add(id);
      edgesRef.current.filter((edge) => edge.target === id).forEach((edge) => visit(edge.source));
      visiting.delete(id);
      visited.add(id);
      ordered.push(id);
    };
    visit(targetId);
    return ordered;
  }

  function incomingNodes(nodeId: string, working: WorkflowNode[]) {
    return edgesRef.current.filter((edge) => edge.target === nodeId).map((edge) => working.find((node) => node.id === edge.source)).filter((node): node is WorkflowNode => Boolean(node));
  }

  function cacheKeyFor(node: WorkflowNode, upstream: WorkflowNode[]) {
    return JSON.stringify({ kind: node.data.kind, config: node.data.config, upstream: upstream.map((item) => ({ id: item.id, cacheKey: item.data.cacheKey, resultId: item.data.result?.id, resultUrl: item.data.result?.url })) });
  }

  function updateWorkingNode(working: WorkflowNode[], nodeId: string, patch: Partial<WorkflowNode['data']>) {
    const next = working.map((node) => node.id === nodeId ? { ...node, data: { ...node.data, ...patch } } : node);
    setNodes(next);
    nodesRef.current = next;
    return next;
  }

  async function waitForVideo(jobId: string, progress: (value: number) => void) {
    for (let attempt = 0; attempt < 1200; attempt += 1) {
      const job = await getJob(jobId);
      if (job.status === 'failed') throw new Error(job.error || '视频生成失败。');
      if (job.status === 'video_ready' || job.status === 'completed') return job;
      progress(job.status === 'generating_video' ? 55 : 30);
      await delay(1500);
    }
    throw new Error('视频生成等待超时。');
  }

  async function waitForConversion(jobId: string, progress: (value: number) => void) {
    for (let attempt = 0; attempt < 2400; attempt += 1) {
      const job = await getConversionJob(jobId);
      progress(Math.max(12, job.progress));
      if (job.status === 'failed') throw new Error(job.error || '骨骼转换失败。');
      if (job.status === 'completed') return job;
      await delay(2000);
    }
    throw new Error('骨骼转换等待超时。');
  }

  async function executeNode(node: WorkflowNode, upstream: WorkflowNode[], progress: (value: number) => void): Promise<{ result: WorkflowResult; runtime?: RuntimeOutput }> {
    const firstByType = (type: WorkflowDataType) => upstream.find((item) => item.data.outputType === type);
    switch (node.data.kind) {
      case 'person-tags':
        return { result: { type: 'config', name: '人物参数' } };
      case 'image-generator': {
        const tagsNode = firstByType('config');
        const tags = tagsNode?.data.config ?? {};
        const request: GenerateReferenceImagesRequest = {
          ...tags,
          prompt: configString(node, 'prompt'), negativePrompt: configString(node, 'negativePrompt'),
          modelName: configString(node, 'modelName'), ratio: configString(node, 'ratio'), quality: validImageQuality(configString(node, 'modelName'), configString(node, 'quality')),
          resolution: configString(node, 'resolution') === '由质量决定' ? undefined : configString(node, 'resolution'), count: configNumber(node, 'count'),
          tags: ['节点工作流', '数字人参考图'], usageTags: ['视频驱动参考图'], status: 'ready'
        } as GenerateReferenceImagesRequest;
        progress(25);
        const payload = await generateReferenceImages(request);
        const asset = payload.assets[0];
        if (!asset) throw new Error('图片模型没有返回可用图片。');
        return { result: { type: 'image', id: asset.id, name: asset.name, url: asset.imageUrl, previewKind: 'image' }, runtime: { referenceImage: asset } };
      }
      case 'local-image':
      case 'image-assets': {
        const assets = await listReferenceImages();
        const asset = assets.find((item) => item.id === configString(node, 'assetId')) ?? assets[0];
        if (!asset) throw new Error('人物镜头图库中没有可用图片。');
        return { result: { type: 'image', id: asset.id, name: asset.name, url: asset.imageUrl, previewKind: 'image' }, runtime: { referenceImage: asset } };
      }
      case 'image-crop': {
        const imageNode = firstByType('image');
        if (!imageNode?.data.result?.url) throw new Error('裁切节点缺少上游图片。');
        const upstreamRuntime = runtimeOutputs.current.get(imageNode.id);
        const inputFile = upstreamRuntime?.file ?? await urlToFile(imageNode.data.result.url, `${imageNode.data.result.name}.png`);
        progress(35);
        const file = await cropImage(inputFile, configString(node, 'ratio'), configNumber(node, 'quality'));
        const url = URL.createObjectURL(file);
        return { result: { type: 'image', name: file.name, url, previewKind: 'image' }, runtime: { file, referenceImage: upstreamRuntime?.referenceImage } };
      }
      case 'video-prompt':
        return { result: { type: 'prompt', name: configString(node, 'action') || '视频提示词' } };
      case 'video-generator': {
        const imageNode = firstByType('image');
        const promptNode = firstByType('prompt');
        if (!imageNode?.data.result?.url) throw new Error('视频生成节点缺少上游图片。');
        if (!promptNode) throw new Error('视频生成节点缺少提示词节点。');
        const upstreamRuntime = runtimeOutputs.current.get(imageNode.id);
        const referenceImage = upstreamRuntime?.referenceImage;
        const imageFile = upstreamRuntime?.file ?? await urlToFile(imageNode.data.result.url, `${imageNode.data.result.name}.png`);
        const request: CreateJobRequest = {
          provider: configString(node, 'provider') as CreateJobRequest['provider'], modelName: configString(node, 'modelName'),
          duration: configNumber(node, 'duration'), resolution: configString(node, 'resolution'), aspectRatio: configString(node, 'aspectRatio'),
          estimatedCost: configString(node, 'estimatedCost'), outputMode: (configString(promptNode, 'outputMode') || configString(node, 'outputMode')) as CreateJobRequest['outputMode'],
          seed: configString(node, 'seed') || undefined,
          characterId: referenceImage?.characterId || referenceImage?.id,
          characterName: referenceImage?.characterName || referenceImage?.name,
          referenceImageId: referenceImage?.id,
          stateTag: configString(promptNode, 'stateTag') || configString(promptNode, 'expression') || configString(promptNode, 'action'),
          prompt: configString(promptNode, 'prompt'), negativePrompt: configString(promptNode, 'negativePrompt'),
          action: configString(promptNode, 'action'), expression: configString(promptNode, 'expression'), camera: configString(promptNode, 'camera')
        };
        progress(15);
        const created = await createJob(request, imageFile);
        const completed = await waitForVideo(created.jobId, progress);
        const videos = await listSourceVideos();
        const source = videos.find((item) => item.generationJobId === completed.jobId || item.videoUrl === completed.outputs.videoUrl);
        return { result: { type: 'video', id: source?.id, sourceId: source?.id, jobId: completed.jobId, name: source?.name || configString(promptNode, 'action'), url: completed.outputs.videoUrl, previewKind: 'video' }, runtime: { videoJob: completed, sourceVideo: source } };
      }
      case 'local-video':
      case 'video-assets': {
        const assets = await listSourceVideos();
        const asset = assets.find((item) => item.id === configString(node, 'assetId')) ?? assets[0];
        if (!asset) throw new Error('源视频素材库中没有可用视频。');
        return { result: { type: 'video', id: asset.id, sourceId: asset.id, name: asset.name, url: asset.videoUrl, previewKind: 'video' }, runtime: { sourceVideo: asset } };
      }
      case 'video-tags': {
        const videoNode = firstByType('video');
        if (!videoNode?.data.result) throw new Error('视频打标节点缺少上游视频。');
        const assets = await listSourceVideos();
        const source = assets.find((item) => item.id === videoNode.data.result?.sourceId || item.generationJobId === videoNode.data.result?.jobId || item.videoUrl === videoNode.data.result?.url);
        if (!source) throw new Error('上游视频尚未进入源视频素材库，请稍后重试。');
        const metadata: SourceVideoMetadataInput = {
          name: configString(node, 'name'), actionName: configString(node, 'actionName'), actionCategory: configString(node, 'actionCategory'),
          characterId: source.characterId, characterName: source.characterName, referenceImageId: source.referenceImageId,
          stateTag: configString(node, 'stateTag') || source.stateTag || configString(node, 'emotion'),
          emotion: configString(node, 'emotion'), emotionColor: configString(node, 'emotionColor'),
          intensity: configString(node, 'intensity') as SourceVideoMetadataInput['intensity'],
          usageTags: configString(node, 'usageTags').split(/[,，]/).map((item) => item.trim()).filter(Boolean),
          loopable: Boolean(node.data.config.loopable), notes: configString(node, 'notes'), status: 'ready'
        };
        const updated = await updateSourceVideo(source.id, metadata);
        return { result: { type: 'video', id: updated.id, sourceId: updated.id, name: updated.name, url: updated.videoUrl, previewKind: 'video' }, runtime: { sourceVideo: updated } };
      }
      case 'face-blend':
        return { result: { type: 'blend', name: configString(node, 'faceMotionMode') === 'face_only' ? '仅面部，锁定头颈' : '面部 + 头颈运动' } };
      case 'ue-conversion': {
        const videoNode = firstByType('video');
        const blendNode = firstByType('blend');
        if (!videoNode?.data.result?.sourceId) throw new Error('骨骼转换需要已入库并完成打标的视频。');
        progress(8);
        const created = await createConversion({
          sourceVideoId: videoNode.data.result.sourceId,
          mode: configString(node, 'mode') as 'face' | 'body' | 'face_and_body',
          faceMotionMode: (blendNode ? configString(blendNode, 'faceMotionMode') : 'face_only') as 'face_only' | 'face_with_neck',
          bodyHeight: configNumber(node, 'bodyHeight'), enableFootLocking: Boolean(node.data.config.enableFootLocking),
          actionName: configString(node, 'actionName'), actionEnglishName: configString(node, 'actionEnglishName'), actionDescription: configString(node, 'actionDescription')
        });
        const completed = await waitForConversion(created.id, progress);
        return { result: { type: 'motion', id: completed.id, jobId: completed.id, sourceId: videoNode.data.result.sourceId, name: completed.actionName, url: videoNode.data.result.url, previewKind: 'video' }, runtime: { conversionJob: completed } };
      }
      case 'motion-output': {
        const conversionNode = firstByType('motion');
        const conversionId = conversionNode?.data.result?.jobId;
        if (!conversionId) throw new Error('动作资产节点缺少已完成的骨骼转换结果。');
        const assets = await listMotionAssets();
        const asset = assets.find((item) => item.sourceConversionId === conversionId);
        if (!asset) throw new Error('转换已完成，但动作资产库暂未找到输出文件。');
        return { result: { type: 'motion', id: asset.id, jobId: conversionId, name: asset.name, url: asset.previewVideoUrl || conversionNode.data.result?.url, previewKind: asset.previewVideoUrl ? 'video' : 'motion' }, runtime: { motionAsset: asset } };
      }
      case 'motion-assets': {
        const assets = await listMotionAssets();
        const asset = assets.find((item) => item.id === configString(node, 'assetId')) ?? assets[0];
        if (!asset) throw new Error('动作资产库中没有可用骨骼资产。');
        return { result: { type: 'motion', id: asset.id, name: asset.name, url: asset.previewVideoUrl, previewKind: asset.previewVideoUrl ? 'video' : 'motion' }, runtime: { motionAsset: asset } };
      }
    }
  }

  async function runToNode(targetId: string) {
    if (running) return;
    const token = ++runTokenRef.current;
    setRunning(true);
    setMessage('正在计算当前节点之前的依赖。');
    try {
      const order = dependencyOrder(targetId);
      let working = nodesRef.current;
      for (const nodeId of order) {
        if (token !== runTokenRef.current) throw new Error('运行已停止。');
        const node = working.find((item) => item.id === nodeId);
        if (!node) continue;
        const upstream = incomingNodes(node.id, working);
        const key = cacheKeyFor(node, upstream);
        const reusable = node.data.cacheKey === key && node.data.result && node.data.runState !== 'error' && (node.data.kind !== 'image-crop' || runtimeOutputs.current.has(node.id));
        if (reusable) {
          working = updateWorkingNode(working, node.id, { runState: 'skipped', progress: 100, error: undefined });
          continue;
        }
        working = updateWorkingNode(working, node.id, { runState: 'running', progress: 4, error: undefined });
        const progress = (value: number) => {
          if (token !== runTokenRef.current) throw new Error('运行已停止。');
          working = updateWorkingNode(working, node.id, { progress: Math.min(99, Math.max(4, value)) });
        };
        try {
          const output = await executeNode(node, upstream, progress);
          if (output.runtime) runtimeOutputs.current.set(node.id, output.runtime);
          working = updateWorkingNode(working, node.id, { runState: 'success', progress: 100, cacheKey: key, result: output.result, error: undefined });
        } catch (error) {
          const text = error instanceof Error ? error.message : String(error);
          working = updateWorkingNode(working, node.id, { runState: 'error', progress: 100, error: text });
          throw new Error(`${node.data.label}：${text}`);
        }
      }
      await refreshResources();
      await onDataChanged();
      setMessage(`“${working.find((node) => node.id === targetId)?.data.label ?? '当前节点'}”运行完成，未变化的上游节点已使用缓存。`);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : String(error));
    } finally {
      setRunning(false);
    }
  }

  function runWholeWorkflow() {
    const sinks = nodes.filter((node) => !edges.some((edge) => edge.source === node.id));
    const target = sinks.find((node) => node.data.kind === 'motion-output') ?? sinks[0];
    if (target) void runToNode(target.id);
  }

  function stopRun() {
    runTokenRef.current += 1;
    setRunning(false);
    setNodes((current) => current.map((node) => node.data.runState === 'running' ? { ...node, data: { ...node.data, runState: 'stale', error: '用户停止了运行。' } } : node));
    setMessage('已请求停止，正在运行的远程任务不会被删除，但后续节点不会继续。');
  }

  const filteredTemplates = nodeTemplates.filter((template) => {
    const query = search.trim().toLowerCase();
    return !query || `${template.label}${template.category}${template.description}`.toLowerCase().includes(query);
  });

  return <section className="workflow-editor-shell" style={{ '--inspector-height': `${inspectorHeight}px` } as React.CSSProperties}>
    <aside className="workflow-library">
      <div className="workflow-side-title"><strong>节点库</strong><small>点击添加到画布</small></div>
      <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="搜索节点" />
      <div className="workflow-template-list">{filteredTemplates.map((template) => <button key={template.kind} onClick={() => addTemplateNode(template.kind)} type="button" style={{ '--node-accent': template.accent } as React.CSSProperties}><i /><span><strong>{template.label}</strong><small>{template.category}</small></span><b>+</b></button>)}</div>
      <div className="workflow-shortcuts"><strong>快捷操作</strong><span>撤销：Ctrl + Z</span><span>重做：Ctrl + Y</span><span>复制：Ctrl + C</span><span>粘贴：Ctrl + V</span></div>
    </aside>
    <div className="workflow-canvas-wrap">
      <ReactFlow nodes={displayedNodes} edges={edges} nodeTypes={nodeTypes} onNodesChange={handleNodesChange} onEdgesChange={handleEdgesChange} onConnect={handleConnect} isValidConnection={isValidConnection} defaultViewport={{ x: 36, y: 100, zoom: 0.68 }} minZoom={0.18} maxZoom={1.6} deleteKeyCode={['Backspace', 'Delete']} proOptions={{ hideAttribution: true }}>
        <Background color="#263546" gap={24} size={1.2} variant={BackgroundVariant.Dots} />
        <MiniMap className="workflow-minimap" nodeColor={(node) => String(node.data?.accent || '#64748b')} maskColor="rgba(5, 10, 17, 0.78)" pannable zoomable />
        <Controls className="workflow-controls" showInteractive={false} />
        <Panel className="workflow-canvas-toolbar" position="top-left">
          <button onClick={undo} title="撤销" type="button"><Undo2 size={14} /></button><button onClick={redo} title="重做" type="button"><Redo2 size={14} /></button>
          <button onClick={copySelection} title="复制" type="button"><Copy size={14} /></button><button onClick={pasteSelection} title="粘贴" type="button"><ClipboardPaste size={14} /></button>
          <span />
          <button onClick={saveWorkflow} title="保存工作流" type="button"><Save size={14} />保存</button><button onClick={autoLayout} title="自动排列" type="button"><LayoutGrid size={14} />排列</button><button onClick={restoreMainWorkflow} title="恢复主流程" type="button"><RotateCcw size={14} />恢复</button>
          {running ? <button className="stop" onClick={stopRun} type="button"><Square size={13} fill="currentColor" />停止</button> : <button className="run" onClick={runWholeWorkflow} type="button"><Play size={13} fill="currentColor" />运行全部</button>}
        </Panel>
        <Panel className="workflow-canvas-message" position="bottom-center">{message}</Panel>
      </ReactFlow>
    </div>
    <div className="workflow-inspector-resizer" onPointerDown={startInspectorResize} role="separator" aria-label="调整节点设置区域高度" />
    <WorkflowInspector node={selectedNode} referenceImages={referenceImages} sourceVideos={sourceVideos} motionAssets={motionAssets} providerSettings={providerSettings} onConfig={updateConfig} onText={updateNodeText} onRun={(id) => void runToNode(id)} onDelete={deleteNode} onUploadImage={(id, file) => void uploadImageForNode(id, file)} onUploadVideo={(id, file) => void uploadVideoForNode(id, file)} />
  </section>;
}
