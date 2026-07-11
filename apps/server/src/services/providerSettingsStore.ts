import fs from 'node:fs/promises';
import path from 'node:path';
import type { ProviderSettings } from '@ai2mhrig/shared';
import { config } from '../config.js';

const settingsPath = path.join(config.storage.appConfig, 'provider-settings.json');

export function defaultProviderSettings(): ProviderSettings {
  return {
    activeProvider: (config.videoProvider.toLowerCase() === 'libtv' ? 'libtv' : config.videoProvider.toLowerCase() === 'jimeng' ? 'jimeng' : 'mock'),
    jimeng: {
      cliPath: config.jimeng.cliPath,
      shell: config.jimeng.shell,
      timeoutMs: config.jimeng.timeoutMs,
      activeAccountId: 'jimeng-1',
      modelVersion: 'seedance2.0mini',
      videoResolution: '720p',
      duration: 4,
      accounts: [
        { id: 'jimeng-1', name: '即梦账号 1' },
        { id: 'jimeng-2', name: '即梦账号 2' },
        { id: 'jimeng-3', name: '即梦账号 3' }
      ]
    },
    libtv: {
      cliPath: 'libtv',
      modelName: 'Seedance 2.0 Mini',
      imageModelName: 'Lib Image',
      imageRatio: '1:1',
      imageQuality: 'medium',
      imageResolution: '2K',
      imageCount: 1,
      modeType: 'singleImage2video',
      ratio: '16:9',
      resolution: '480p',
      duration: 4,
      enableSound: false,
      count: 1
    }
  };
}

function mergeSettings(saved: Partial<ProviderSettings>): ProviderSettings {
  const defaults = defaultProviderSettings();
  return {
    ...defaults,
    ...saved,
    jimeng: {
      ...defaults.jimeng,
      ...saved.jimeng,
      accounts: saved.jimeng?.accounts?.length ? saved.jimeng.accounts : defaults.jimeng.accounts
    },
    libtv: {
      ...defaults.libtv,
      ...saved.libtv
    }
  };
}

export async function getProviderSettings(): Promise<ProviderSettings> {
  await fs.mkdir(config.storage.appConfig, { recursive: true });

  try {
    const raw = await fs.readFile(settingsPath, 'utf8');
    return mergeSettings(JSON.parse(raw) as Partial<ProviderSettings>);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
      return defaultProviderSettings();
    }
    throw error;
  }
}

export async function saveProviderSettings(settings: ProviderSettings): Promise<ProviderSettings> {
  await fs.mkdir(config.storage.appConfig, { recursive: true });
  const merged = mergeSettings(settings);
  await fs.writeFile(settingsPath, JSON.stringify(merged, null, 2), 'utf8');
  return merged;
}
