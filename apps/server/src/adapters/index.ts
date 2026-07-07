import { config } from '../config.js';
import { JimengVideoAdapter } from './jimengAdapter.js';
import { MockVideoAdapter } from './mockVideoAdapter.js';
import type { VideoGenerationAdapter } from './types.js';

export function createVideoAdapter(): VideoGenerationAdapter {
  if (config.videoProvider.toLowerCase() === 'jimeng') {
    return new JimengVideoAdapter();
  }

  return new MockVideoAdapter();
}
