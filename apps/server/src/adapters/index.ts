import type { ProviderSettings, VideoProviderId } from '@ai2mhrig/shared';
import { JimengVideoAdapter } from './jimengAdapter.js';
import { LibTvVideoAdapter } from './libtvAdapter.js';
import { MockVideoAdapter } from './mockVideoAdapter.js';
import type { VideoGenerationAdapter } from './types.js';

export function createVideoAdapter(provider: VideoProviderId, settings: ProviderSettings): VideoGenerationAdapter {
  if (provider === 'jimeng') {
    return new JimengVideoAdapter(settings.jimeng);
  }

  if (provider === 'libtv') {
    return new LibTvVideoAdapter(settings.libtv);
  }

  return new MockVideoAdapter();
}
