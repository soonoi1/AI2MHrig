import fs from 'node:fs/promises';
import path from 'node:path';
import type { ManagedPromptPreset } from '@ai2mhrig/shared';
import { config } from '../config.js';

const storePath = path.join(config.storage.appConfig, 'managed-prompt-presets.json');

async function readPresets(): Promise<ManagedPromptPreset[]> {
  await fs.mkdir(config.storage.appConfig, { recursive: true });
  try {
    return JSON.parse(await fs.readFile(storePath, 'utf8')) as ManagedPromptPreset[];
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return [];
    throw error;
  }
}

export async function listManagedPromptPresets() {
  return (await readPresets()).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export async function saveManagedPromptPresets(presets: ManagedPromptPreset[]) {
  const existing = await readPresets();
  const ids = new Set(existing.map((preset) => preset.id));
  const next = [...presets.filter((preset) => !ids.has(preset.id)), ...existing];
  await fs.mkdir(config.storage.appConfig, { recursive: true });
  await fs.writeFile(storePath, JSON.stringify(next, null, 2), 'utf8');
  return next;
}
