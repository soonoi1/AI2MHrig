import { Router } from 'express';
import type { PromptAgentGenerateRequest } from '@ai2mhrig/shared';
import { generateManagedPromptPresets, getPromptAgentStatus } from '../services/promptAgent.js';
import { listManagedPromptPresets } from '../services/promptPresetStore.js';

export const promptAgentRouter = Router();

promptAgentRouter.get('/status', (_req, res) => res.json(getPromptAgentStatus()));
promptAgentRouter.get('/presets', async (_req, res, next) => {
  try { res.json({ presets: await listManagedPromptPresets() }); } catch (error) { next(error); }
});
promptAgentRouter.post('/generate', async (req, res, next) => {
  try {
    const request = req.body as PromptAgentGenerateRequest;
    if (!request.message?.trim()) { res.status(400).json({ error: '请先告诉助手想要什么预设组。' }); return; }
    res.status(201).json(await generateManagedPromptPresets(request));
  } catch (error) { next(error); }
});
