import express from 'express';
import cors from 'cors';
import path from 'node:path';
import os from 'node:os';
import { config } from './config.js';
import { initStorage } from './services/jobStore.js';
import { jobsRouter } from './routes/jobs.js';
import { providerSettingsRouter } from './routes/providerSettings.js';
import { referenceImagesRouter } from './routes/referenceImages.js';
import { sourceVideosRouter } from './routes/sourceVideos.js';
import { conversionsRouter } from './routes/conversions.js';
import { motionAssetsRouter } from './routes/motionAssets.js';
import { promptAgentRouter } from './routes/promptAgent.js';
import { getProviderSettings } from './services/providerSettingsStore.js';
import { resumeConversionQueue } from './services/conversionRunner.js';

await initStorage();
await resumeConversionQueue();

const app = express();

app.use(cors());
app.use(express.json());
app.use('/media/uploads', express.static(config.storage.uploads));
app.use('/media/videos', express.static(config.storage.videos));
app.use('/media/exports', express.static(config.storage.exports));

app.get('/api/health', async (_req, res, next) => {
  try {
    const settings = await getProviderSettings();
    res.json({ ok: true, provider: settings.activeProvider });
  } catch (error) {
    next(error);
  }
});

app.use('/api/jobs', jobsRouter);
app.use('/api/provider-settings', providerSettingsRouter);
app.use('/api/reference-images', referenceImagesRouter);
app.use('/api/source-videos', sourceVideosRouter);
app.use('/api/conversions', conversionsRouter);
app.use('/api/motion-assets', motionAssetsRouter);
app.use('/api/prompt-agent', promptAgentRouter);

app.use(express.static(path.resolve(config.repoRoot, 'apps/web/dist')));

app.use((error: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  const message = error instanceof Error ? error.message : String(error);
  res.status(500).json({ error: message });
});

const server = app.listen(config.port, config.host, () => {
  const networkAddresses = Object.values(os.networkInterfaces())
    .flatMap((items) => items ?? [])
    .filter((item) => item.family === 'IPv4' && !item.internal)
    .map((item) => `http://${item.address}:${config.port}`);
  console.log(`AI2MHrig server running at http://localhost:${config.port}`);
  for (const address of networkAddresses) {
    console.log(`LAN access: ${address}`);
  }
  console.log(`Video provider: ${config.videoProvider}`);
});

server.ref();
server.on('error', (error) => {
  console.error('AI2MHrig server error:', error);
});
server.on('close', () => {
  console.log('AI2MHrig server stopped.');
});
