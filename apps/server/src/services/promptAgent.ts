import crypto from 'node:crypto';
import type { ManagedPromptPreset, PromptAgentGenerateRequest, PromptAgentGenerateResponse, PromptAgentStatus } from '@ai2mhrig/shared';
import { config } from '../config.js';
import { saveManagedPromptPresets } from './promptPresetStore.js';

type AgentDraft = {
  groupName?: unknown;
  groupDescription?: unknown;
  parameterPatch?: Record<string, unknown>;
  presets?: Array<Record<string, unknown>>;
};

const outputModes = new Set(['face', 'body', 'face_and_body']);

const fixedFormat = `你是 AI2MHrig 的提示词预设管理员。只负责生成数字人图生视频的中文预设，不执行视频生成。
用户给出需要后，输出严格 JSON，不能使用 Markdown 或解释文字：
{
  "groupName": "中文预设组名称",
  "groupDescription": "这组预设适用场景",
  "parameterPatch": {"action":"建议动作名","expression":"建议情绪","outputMode":"face|body|face_and_body","stateTag":"手动状态分类","camera":"建议镜头","style":"建议画面风格"},
  "presets": [
    {"label":"中文预设名称","action":"中文动作名","expression":"中文表情","outputMode":"face|body|face_and_body","prompt":"完整中文正向提示词","negativePrompt":"完整中文排除内容"}
  ]
}
规则：预设必须保持人物身份、服装、光照和背景稳定；固定镜头；动作幅度与驱动范围匹配；结尾尽量回到稳定姿态；不要建议镜头切换、多人、肢体遮挡或夸张失真。`;

export function getPromptAgentStatus(): PromptAgentStatus {
  const configured = Boolean(config.promptAgent.apiKey);
  return {
    provider: config.promptAgent.provider,
    model: config.promptAgent.model,
    configured,
    detail: configured ? '已配置，可生成并保存预设。' : '未配置模型密钥。请在服务器 .env 中填写提示词助手密钥。'
  };
}

function extractOpenAiText(payload: any) {
  if (typeof payload.output_text === 'string') return payload.output_text;
  const content = Array.isArray(payload.output) ? payload.output.flatMap((item: any) => item.content ?? []) : [];
  return content.map((item: any) => item.text ?? item.value ?? '').filter(Boolean).join('\n');
}

function parseDraft(text: string): AgentDraft {
  const normalized = text.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '');
  try {
    return JSON.parse(normalized) as AgentDraft;
  } catch {
    throw new Error('模型返回的内容不是预设格式，请换一种更明确的说法后重试。');
  }
}

function readText(value: unknown, fallback = '') {
  return typeof value === 'string' ? value.trim() : fallback;
}

function normalizeDraft(draft: AgentDraft, requestedCount: number): PromptAgentGenerateResponse {
  const groupName = readText(draft.groupName, '自定义提示词预设组');
  const groupDescription = readText(draft.groupDescription, '由提示词助手生成。');
  const groupId = `agent_${Date.now().toString(36)}_${crypto.randomUUID().slice(0, 6)}`;
  const createdAt = new Date().toISOString();
  const rawPresets = Array.isArray(draft.presets) ? draft.presets.slice(0, requestedCount) : [];
  if (!rawPresets.length) throw new Error('模型没有返回可保存的预设。');
  const presets: ManagedPromptPreset[] = rawPresets.map((item, index) => {
    const outputMode = readText(item.outputMode, 'face');
    const prompt = readText(item.prompt);
    const negativePrompt = readText(item.negativePrompt);
    if (!prompt || !negativePrompt || !outputModes.has(outputMode)) throw new Error(`第 ${index + 1} 条预设格式不完整。`);
    return {
      id: `${groupId}_${index + 1}`,
      groupId,
      groupName,
      groupDescription,
      category: groupId,
      label: readText(item.label, `${groupName} ${index + 1}`),
      action: readText(item.action, '自然待机'),
      expression: readText(item.expression, '中性'),
      outputMode: outputMode as ManagedPromptPreset['outputMode'],
      prompt,
      negativePrompt,
      createdAt
    };
  });
  const patch = draft.parameterPatch ?? {};
  const patchMode = readText(patch.outputMode);
  return {
    groupName,
    groupDescription,
    parameterPatch: {
      action: readText(patch.action) || undefined,
      expression: readText(patch.expression) || undefined,
      outputMode: outputModes.has(patchMode) ? patchMode as ManagedPromptPreset['outputMode'] : undefined,
      stateTag: readText(patch.stateTag) || undefined,
      camera: readText(patch.camera) || undefined,
      style: readText(patch.style) || undefined
    },
    presets
  };
}

async function askModel(request: PromptAgentGenerateRequest) {
  if (!config.promptAgent.apiKey) throw new Error('提示词助手尚未配置密钥。请在 .env 中填写 PROMPT_AGENT_API_KEY 或 OPENAI_API_KEY。');
  const count = Math.min(20, Math.max(1, Number(request.count) || 10));
  const input = `用户需求：${request.message}\n需要生成 ${count} 条不同预设。\n当前视频参数：${JSON.stringify(request.currentParameters ?? {})}`;
  if (config.promptAgent.provider === 'local') {
    const response = await fetch(`${config.promptAgent.baseUrl.replace(/\/$/, '')}/chat/completions`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${config.promptAgent.apiKey}` },
      body: JSON.stringify({ model: config.promptAgent.model, temperature: 0.5, messages: [{ role: 'system', content: fixedFormat }, { role: 'user', content: input }] })
    });
    if (!response.ok) throw new Error(`本地模型请求失败：${response.status}。`);
    const payload = await response.json() as any;
    return readText(payload.choices?.[0]?.message?.content);
  }
  const response = await fetch(`${config.promptAgent.baseUrl.replace(/\/$/, '')}/responses`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${config.promptAgent.apiKey}` },
    body: JSON.stringify({ model: config.promptAgent.model, instructions: fixedFormat, input, reasoning: { effort: 'low' }, text: { verbosity: 'low' } })
  });
  if (!response.ok) throw new Error(`在线模型请求失败：${response.status}。请检查模型名称和密钥。`);
  return extractOpenAiText(await response.json());
}

export async function generateManagedPromptPresets(request: PromptAgentGenerateRequest) {
  const count = Math.min(20, Math.max(1, Number(request.count) || 10));
  const draft = normalizeDraft(parseDraft(await askModel(request)), count);
  await saveManagedPromptPresets(draft.presets);
  return draft;
}
