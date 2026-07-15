export type JobStatus =
  | 'pending'
  | 'generating_video'
  | 'video_ready'
  | 'converting_ue'
  | 'completed'
  | 'failed';

export type OutputMode = 'face' | 'body' | 'face_and_body';
export type VideoProviderId = 'mock' | 'jimeng' | 'libtv';
export type SourceVideoSourceType = 'upload' | 'ai_generated' | 'linked_file';
export type SourceVideoStatus = 'draft' | 'ready' | 'generated' | 'uploaded' | 'converted' | 'failed' | 'rejected';
export type MotionIntensity = 'low' | 'medium' | 'high';
export type ReferenceImageSourceType = 'libtv_generated' | 'upload' | 'linked_file';
export type ReferenceImageShotType = 'face' | 'portrait' | 'half_body' | 'full_body';
export type ReferenceImageStatus = 'draft' | 'ready' | 'used_for_video' | 'rejected';

export type PipelineStageKey = 'video' | 'ue_validation' | 'ue_automation';

export interface StageState {
  key: PipelineStageKey;
  title: string;
  status: 'ready' | 'running' | 'done' | 'reserved' | 'failed';
  description: string;
}

export interface CreateJobRequest {
  provider?: VideoProviderId;
  modelName?: string;
  aspectRatio?: string;
  estimatedCost?: string;
  prompt: string;
  negativePrompt?: string;
  character?: string;
  characterId?: string;
  characterName?: string;
  referenceImageId?: string;
  stateTag?: string;
  action?: string;
  expression?: string;
  camera?: string;
  style?: string;
  duration: number;
  resolution: string;
  seed?: string;
  outputMode: OutputMode;
}

export interface JobInput extends CreateJobRequest {
  imagePath: string;
  imageUrl: string;
}

export interface JobOutputs {
  videoPath?: string;
  videoUrl?: string;
  ueTargetFolder: string;
  faceAssets: string[];
  bodyAssets: string[];
  sequenceAssets: string[];
}

export interface JobRecord {
  jobId: string;
  status: JobStatus;
  createdAt: string;
  updatedAt: string;
  input: JobInput;
  outputs: JobOutputs;
  stages: StageState[];
  logs: string[];
  error: string | null;
}

export interface CreateJobResponse {
  job: JobRecord;
}

export interface JobsResponse {
  jobs: JobRecord[];
}

export interface HealthResponse {
  ok: boolean;
  provider: string;
}

export interface ManagedPromptPreset {
  id: string;
  groupId: string;
  groupName: string;
  groupDescription: string;
  category: string;
  label: string;
  prompt: string;
  negativePrompt: string;
  action: string;
  expression: string;
  outputMode: OutputMode;
  createdAt: string;
}

export interface PromptAgentStatus {
  provider: 'openai' | 'local';
  model: string;
  configured: boolean;
  detail: string;
}

export interface PromptAgentGenerateRequest {
  message: string;
  count?: number;
  currentParameters?: Partial<Pick<CreateJobRequest, 'action' | 'expression' | 'outputMode' | 'duration' | 'resolution' | 'aspectRatio' | 'camera' | 'style' | 'stateTag'>>;
}

export interface PromptAgentGenerateResponse {
  groupName: string;
  groupDescription: string;
  parameterPatch: Partial<Pick<CreateJobRequest, 'action' | 'expression' | 'outputMode' | 'stateTag' | 'camera' | 'style'>>;
  presets: ManagedPromptPreset[];
}

export interface ManagedPromptPresetsResponse {
  presets: ManagedPromptPreset[];
}

export interface SourceVideoAsset {
  id: string;
  name: string;
  characterId?: string;
  characterName?: string;
  referenceImageId?: string;
  stateTag?: string;
  sourceType: SourceVideoSourceType;
  provider?: VideoProviderId | 'manual';
  videoPath: string;
  videoUrl: string;
  originalPath?: string;
  referenceImagePath?: string;
  referenceImageUrl?: string;
  generationJobId?: string;
  prompt?: string;
  negativePrompt?: string;
  actionName: string;
  actionCategory: string;
  tags: string[];
  emotion?: string;
  emotionColor?: string;
  intensity: MotionIntensity;
  usageTags: string[];
  loopable: boolean;
  status: SourceVideoStatus;
  notes?: string;
  metadata?: {
    width?: number;
    height?: number;
    fps?: number;
    duration?: number;
    frameCount?: number;
    format?: string;
  };
  createdAt: string;
  updatedAt: string;
}

export interface SourceVideoMetadataInput {
  name?: string;
  characterId?: string;
  characterName?: string;
  referenceImageId?: string;
  stateTag?: string;
  actionName?: string;
  actionCategory?: string;
  tags?: string[];
  emotion?: string;
  emotionColor?: string;
  intensity?: MotionIntensity;
  usageTags?: string[];
  loopable?: boolean;
  notes?: string;
  status?: SourceVideoStatus;
}

export interface SourceVideosResponse {
  assets: SourceVideoAsset[];
}

export interface SourceVideoResponse {
  asset: SourceVideoAsset;
}

export interface ReferenceImageAsset {
  id: string;
  name: string;
  characterId: string;
  characterName: string;
  sourceType: ReferenceImageSourceType;
  provider?: VideoProviderId | 'manual';
  imagePath: string;
  imageUrl: string;
  originalPath?: string;
  prompt?: string;
  negativePrompt?: string;
  shotType: ReferenceImageShotType;
  ageGroup: string;
  gender: string;
  ethnicity: string;
  skinTone: string;
  hairStyle: string;
  hairColor: string;
  faceShape: string;
  bodyType: string;
  style: string;
  camera: string;
  lighting: string;
  clothing: string;
  background: string;
  tags: string[];
  usageTags: string[];
  status: ReferenceImageStatus;
  notes?: string;
  metadata?: {
    width?: number;
    height?: number;
    format?: string;
  };
  createdAt: string;
  updatedAt: string;
}

export interface ReferenceImageMetadataInput {
  name?: string;
  characterId?: string;
  characterName?: string;
  shotType?: ReferenceImageShotType;
  ageGroup?: string;
  gender?: string;
  ethnicity?: string;
  skinTone?: string;
  hairStyle?: string;
  hairColor?: string;
  faceShape?: string;
  bodyType?: string;
  style?: string;
  camera?: string;
  lighting?: string;
  clothing?: string;
  background?: string;
  tags?: string[];
  usageTags?: string[];
  status?: ReferenceImageStatus;
  notes?: string;
}

export interface ReferenceImagesResponse {
  assets: ReferenceImageAsset[];
}

export interface ReferenceImageResponse {
  asset: ReferenceImageAsset;
}

export interface GenerateReferenceImagesRequest extends ReferenceImageMetadataInput {
  prompt?: string;
  negativePrompt?: string;
  modelName?: string;
  ratio?: string;
  quality?: string;
  resolution?: string;
  count?: number;
}

export interface GenerateReferenceImagesResponse {
  assets: ReferenceImageAsset[];
  logs: string[];
}

export interface JimengAccountConfig {
  id: string;
  name: string;
  configDir?: string;
  notes?: string;
}

export interface JimengProviderConfig {
  cliPath: string;
  shell?: string;
  timeoutMs: number;
  activeAccountId: string;
  accounts: JimengAccountConfig[];
  modelVersion: string;
  videoResolution: string;
  duration: number;
}

export interface LibTvProviderConfig {
  cliPath: string;
  configDir?: string;
  workspaceId?: string;
  projectUuid?: string;
  modelName: string;
  imageModelName: string;
  imageRatio: string;
  imageQuality: string;
  imageResolution: string;
  imageCount: number;
  modeType: string;
  ratio: string;
  resolution: string;
  duration: number;
  enableSound: boolean;
  count: number;
}

export interface ProviderSettings {
  activeProvider: VideoProviderId;
  jimeng: JimengProviderConfig;
  libtv: LibTvProviderConfig;
}

export interface ProviderSettingsResponse {
  settings: ProviderSettings;
}

export type ConversionMode = 'face' | 'body' | 'face_and_body';
export type FaceMotionMode = 'face_only' | 'face_with_neck';
export type ConversionStatus =
  | 'queued'
  | 'preparing'
  | 'running_ue'
  | 'completed'
  | 'failed';
export type ConversionStepKey = 'preflight' | 'extract_frames' | 'ue_solve' | 'export_assets';

export interface ConversionStep {
  key: ConversionStepKey;
  title: string;
  status: 'pending' | 'running' | 'completed' | 'failed';
  description: string;
}

export interface CreateConversionRequest {
  sourceVideoId: string;
  mode: ConversionMode;
  faceMotionMode?: FaceMotionMode;
  actionName?: string;
  actionEnglishName?: string;
  actionDescription?: string;
  ueEditorPath?: string;
  ueProjectPath?: string;
  targetFolder?: string;
  faceSkeletonPath?: string;
  bodySkeletalMeshPath?: string;
  bodyHeight?: number;
  enableFootLocking?: boolean;
}

export interface ConversionOutputs {
  frameDirectory?: string;
  performanceAssetPath?: string;
  faceAnimationAssetPath?: string;
  bodySkeletalMeshAssetPath?: string;
  bodySkeletonAssetPath?: string;
  bodyAnimationAssetPath?: string;
  faceFbxPath?: string;
  bodyFbxPath?: string;
  ueLogPath?: string;
  resultPath?: string;
}

export interface ConversionJob {
  id: string;
  sourceVideoId: string;
  sourceVideoName: string;
  sourceVideoPath: string;
  sourceVideoUrl: string;
  characterId?: string;
  characterName?: string;
  stateTag?: string;
  mode: ConversionMode;
  faceMotionMode: FaceMotionMode;
  actionName: string;
  actionEnglishName: string;
  actionDescription: string;
  status: ConversionStatus;
  progress: number;
  ueEditorPath: string;
  ueProjectPath: string;
  targetFolder: string;
  faceSkeletonPath: string;
  bodySkeletalMeshPath?: string;
  bodyHeight: number;
  enableFootLocking: boolean;
  steps: ConversionStep[];
  outputs: ConversionOutputs;
  logs: string[];
  error: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ConversionJobsResponse {
  jobs: ConversionJob[];
}

export interface ConversionJobResponse {
  job: ConversionJob;
}

export interface ConversionCapability {
  key: 'ue58' | 'project' | 'ffmpeg' | 'face' | 'body';
  label: string;
  available: boolean;
  detail: string;
}

export interface ConversionCapabilitiesResponse {
  capabilities: ConversionCapability[];
  defaults: {
    ueEditorPath: string;
    ueProjectPath: string;
    targetFolder: string;
    faceSkeletonPath: string;
    bodySkeletalMeshPath: string;
  };
}

export type MotionAssetType = 'face' | 'body' | 'face_and_body' | 'unknown';
export type MotionAssetFormat = 'fbx' | 'uasset';
export type MotionAssetSource = 'conversion' | 'manual_upload';

export interface MotionAsset {
  id: string;
  name: string;
  characterId?: string;
  characterName?: string;
  stateTag?: string;
  englishName: string;
  motionType: MotionAssetType;
  format: MotionAssetFormat;
  source: MotionAssetSource;
  fileName: string;
  filePath: string;
  fileUrl: string;
  fileSize: number;
  available: boolean;
  previewVideoPath?: string;
  previewVideoUrl?: string;
  sourceConversionId?: string;
  sourceVideoId?: string;
  sourceVideoName?: string;
  ueAnimationAssetPath?: string;
  skeletonAssetPath?: string;
  notes?: string;
  createdAt: string;
  updatedAt: string;
}

export interface MotionAssetsResponse {
  assets: MotionAsset[];
}

export interface MotionAssetResponse {
  asset: MotionAsset;
}
