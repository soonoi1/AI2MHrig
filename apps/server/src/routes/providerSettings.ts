import { Router } from 'express';
import type { ProviderSettings } from '@ai2mhrig/shared';
import { getProviderSettings, saveProviderSettings } from '../services/providerSettingsStore.js';

export const providerSettingsRouter = Router();

providerSettingsRouter.get('/', async (_req, res, next) => {
  try {
    res.json({ settings: await getProviderSettings() });
  } catch (error) {
    next(error);
  }
});

providerSettingsRouter.put('/', async (req, res, next) => {
  try {
    const settings = req.body as ProviderSettings;
    const saved = await saveProviderSettings(settings);
    res.json({ settings: saved });
  } catch (error) {
    next(error);
  }
});
