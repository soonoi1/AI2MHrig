import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';

function findRepoRoot(startDir: string) {
  let current = startDir;

  while (true) {
    const packagePath = path.join(current, 'package.json');
    if (fs.existsSync(packagePath)) {
      try {
        const packageJson = JSON.parse(fs.readFileSync(packagePath, 'utf8')) as { name?: string };
        if (packageJson.name === 'ai2mhrig') {
          return current;
        }
      } catch {
        // Keep walking upward if this package.json is not readable.
      }
    }

    const parent = path.dirname(current);
    if (parent === current) {
      return process.cwd();
    }
    current = parent;
  }
}

const serverDir = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = process.env.AI2MHRIG_ROOT
  ? path.resolve(process.env.AI2MHRIG_ROOT)
  : findRepoRoot(serverDir);

dotenv.config({ path: path.resolve(repoRoot, '.env') });

export const config = {
  repoRoot,
  port: Number(process.env.PORT ?? 8787),
  publicBaseUrl: process.env.PUBLIC_BASE_URL ?? 'http://localhost:8787',
  videoProvider: process.env.VIDEO_PROVIDER ?? 'mock',
  jimeng: {
    cliPath: process.env.JIMENG_CLI_PATH ?? 'dreamina',
    shell: process.env.JIMENG_SHELL ?? '',
    timeoutMs: Number(process.env.JIMENG_TIMEOUT_MS ?? 1_800_000)
  },
  storage: {
    root: path.resolve(repoRoot, 'storage'),
    uploads: path.resolve(repoRoot, 'storage/uploads'),
    videos: path.resolve(repoRoot, 'storage/videos'),
    sourceVideos: path.resolve(repoRoot, 'storage/source-videos'),
    referenceImages: path.resolve(repoRoot, 'storage/reference-images'),
    jobs: path.resolve(repoRoot, 'storage/jobs'),
    exports: path.resolve(repoRoot, 'storage/exports'),
    appConfig: path.resolve(repoRoot, 'storage/app-config')
  }
};
