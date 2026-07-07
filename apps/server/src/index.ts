import express from 'express';
import cors from 'cors';
import path from 'node:path';
import { config } from './config.js';
import { initStorage } from './services/jobStore.js';
import { jobsRouter } from './routes/jobs.js';

await initStorage();

const app = express();

app.use(cors());
app.use(express.json());
app.use('/media/uploads', express.static(config.storage.uploads));
app.use('/media/videos', express.static(config.storage.videos));
app.use('/media/exports', express.static(config.storage.exports));

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, provider: config.videoProvider });
});

app.use('/api/jobs', jobsRouter);

app.use(express.static(path.resolve(config.repoRoot, 'apps/web/dist')));

app.use((error: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  const message = error instanceof Error ? error.message : String(error);
  res.status(500).json({ error: message });
});

app.listen(config.port, () => {
  console.log(`AI2MHrig server running at http://localhost:${config.port}`);
  console.log(`Video provider: ${config.videoProvider}`);
});
