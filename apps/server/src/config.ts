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
  host: process.env.HOST ?? '0.0.0.0',
  port: Number(process.env.PORT ?? 8790),
  publicBaseUrl: process.env.PUBLIC_BASE_URL ?? 'http://localhost:8790',
  videoProvider: process.env.VIDEO_PROVIDER ?? 'mock',
  promptAgent: {
    provider: process.env.PROMPT_AGENT_PROVIDER === 'local' ? 'local' as const : 'openai' as const,
    model: process.env.PROMPT_AGENT_MODEL ?? 'gpt-5.6-luna',
    baseUrl: process.env.PROMPT_AGENT_BASE_URL ?? (process.env.PROMPT_AGENT_PROVIDER === 'local' ? 'http://127.0.0.1:11434/v1' : 'https://api.openai.com/v1'),
    apiKey: process.env.PROMPT_AGENT_API_KEY ?? process.env.OPENAI_API_KEY ?? ''
  },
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
    conversions: path.resolve(repoRoot, 'storage/conversions'),
    motionAssets: path.resolve(repoRoot, 'storage/motion-assets'),
    exports: path.resolve(repoRoot, 'storage/exports'),
    appConfig: path.resolve(repoRoot, 'storage/app-config')
  },
  unreal: {
    editorPath: process.env.UE58_EDITOR_PATH ?? 'C:\\Program Files\\Epic Games\\UE_5.8\\Engine\\Binaries\\Win64\\UnrealEditor-Cmd.exe',
    projectPath: process.env.UE58_PROJECT_PATH ?? 'D:\\UE5\\metahuman\\digitaltest\\CC5_HS3\\AI2HM\\ai2hmFACE\\ai2hmFACE.uproject',
    targetFolder: process.env.UE58_TARGET_FOLDER ?? '/Game/AI2MHRig/Generated',
    faceSkeletonPath:
      process.env.UE58_FACE_SKELETON_PATH ??
      '/Game/MetaHumans/Common/Face/Face_Archetype_Skeleton.Face_Archetype_Skeleton',
    bodySkeletalMeshPath: process.env.UE58_BODY_SKELETAL_MESH_PATH ?? '',
    targetFrameRate: Math.max(1, Math.round(Number(process.env.UE58_TARGET_FRAME_RATE ?? 30) || 30)),
    timeoutMs: Number(process.env.UE58_TIMEOUT_MS ?? 7_200_000)
  }
};
