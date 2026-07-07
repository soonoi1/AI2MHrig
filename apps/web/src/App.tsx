import { useEffect, useMemo, useState } from 'react';
import type { CreateJobRequest, JobRecord, OutputMode } from '@ai2mhrig/shared';
import { createJob, getHealth, getJob, listJobs } from './api';
import './styles.css';

const statusLabels: Record<JobRecord['status'], string> = {
  pending: '排队中',
  generating_video: '生成视频中',
  video_ready: '视频已生成',
  converting_ue: 'UE 转换中',
  completed: '已完成',
  failed: '失败'
};

const outputModeLabels: Record<OutputMode, string> = {
  face: '面部驱动',
  body: '全身动作',
  face_and_body: '面部 + 全身'
};

const initialForm: CreateJobRequest = {
  prompt: 'single full-body character, fixed camera, clean background, visible hands and feet, stable lighting, no camera cuts',
  negativePrompt: 'motion blur, camera cuts, occluded hands, multiple people, distorted body, unstable face',
  character: '',
  action: '',
  expression: '',
  camera: 'fixed camera, front view',
  style: 'realistic cinematic lighting',
  duration: 5,
  resolution: '1080p',
  seed: '',
  outputMode: 'face_and_body'
};

function absoluteMediaUrl(url?: string) {
  if (!url) {
    return '';
  }
  return url.startsWith('http') ? url : url;
}

export default function App() {
  const [form, setForm] = useState<CreateJobRequest>(initialForm);
  const [image, setImage] = useState<File | null>(null);
  const [preview, setPreview] = useState<string>('');
  const [jobs, setJobs] = useState<JobRecord[]>([]);
  const [activeJobId, setActiveJobId] = useState<string>('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string>('');
  const [provider, setProvider] = useState<string>('loading');

  const activeJob = useMemo(
    () => jobs.find((job) => job.jobId === activeJobId) ?? jobs[0],
    [activeJobId, jobs]
  );

  useEffect(() => {
    void getHealth()
      .then((health) => setProvider(health.provider))
      .catch(() => setProvider('offline'));

    void refreshJobs();
  }, []);

  useEffect(() => {
    if (!activeJob || !['pending', 'generating_video', 'converting_ue'].includes(activeJob.status)) {
      return;
    }

    const timer = window.setInterval(async () => {
      const updated = await getJob(activeJob.jobId);
      setJobs((current) => current.map((job) => (job.jobId === updated.jobId ? updated : job)));
    }, 1500);

    return () => window.clearInterval(timer);
  }, [activeJob]);

  async function refreshJobs() {
    const loaded = await listJobs();
    setJobs(loaded);
    if (loaded[0] && !activeJobId) {
      setActiveJobId(loaded[0].jobId);
    }
  }

  function updateForm<K extends keyof CreateJobRequest>(key: K, value: CreateJobRequest[K]) {
    setForm((current) => ({ ...current, [key]: value }));
  }

  function handleImageChange(file: File | null) {
    setImage(file);
    if (preview) {
      URL.revokeObjectURL(preview);
    }
    setPreview(file ? URL.createObjectURL(file) : '');
  }

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    setError('');

    if (!image) {
      setError('请先上传一张参考图片。');
      return;
    }

    setIsSubmitting(true);
    try {
      const job = await createJob(form, image);
      setJobs((current) => [job, ...current]);
      setActiveJobId(job.jobId);
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : String(submitError));
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <main className="app-shell">
      <section className="hero card">
        <div>
          <p className="eyebrow">AI2MHrig · MVP 0.1</p>
          <h1>图片上传到 AI 视频生成工作台</h1>
          <p className="hero-text">
            第一阶段已实现 Web 上传、参数录入、任务状态追踪和视频生成 adapter。第二阶段 UE5.8 手动验证、第三阶段 UE 自动化桥接已作为流程框架预留。
          </p>
        </div>
        <div className="provider-pill">Video Provider: {provider}</div>
      </section>

      <section className="grid-layout">
        <form className="card form-card" onSubmit={handleSubmit}>
          <div className="section-title">
            <span>01</span>
            <div>
              <h2>创建视频生成任务</h2>
              <p>上传参考图片，填写用于 AI 视频生成的描述和控制参数。</p>
            </div>
          </div>

          <label className="upload-zone">
            {preview ? <img src={preview} alt="上传预览" /> : <span>点击上传参考图片</span>}
            <input type="file" accept="image/*" onChange={(event) => handleImageChange(event.target.files?.[0] ?? null)} />
          </label>

          <label>
            正向提示词
            <textarea value={form.prompt} onChange={(event) => updateForm('prompt', event.target.value)} rows={5} />
          </label>

          <label>
            负向提示词
            <textarea value={form.negativePrompt} onChange={(event) => updateForm('negativePrompt', event.target.value)} rows={3} />
          </label>

          <div className="two-col">
            <label>
              人物描述
              <input value={form.character} onChange={(event) => updateForm('character', event.target.value)} placeholder="例如：年轻女性、写实角色" />
            </label>
            <label>
              动作描述
              <input value={form.action} onChange={(event) => updateForm('action', event.target.value)} placeholder="例如：挥手、走路、说话" />
            </label>
            <label>
              表情描述
              <input value={form.expression} onChange={(event) => updateForm('expression', event.target.value)} placeholder="例如：微笑、严肃、惊讶" />
            </label>
            <label>
              镜头描述
              <input value={form.camera} onChange={(event) => updateForm('camera', event.target.value)} />
            </label>
            <label>
              风格
              <input value={form.style} onChange={(event) => updateForm('style', event.target.value)} />
            </label>
            <label>
              Seed
              <input value={form.seed} onChange={(event) => updateForm('seed', event.target.value)} placeholder="可选" />
            </label>
            <label>
              时长（秒）
              <input type="number" min="1" max="30" value={form.duration} onChange={(event) => updateForm('duration', Number(event.target.value))} />
            </label>
            <label>
              分辨率
              <select value={form.resolution} onChange={(event) => updateForm('resolution', event.target.value)}>
                <option value="720p">720p</option>
                <option value="1080p">1080p</option>
                <option value="1440p">1440p</option>
              </select>
            </label>
          </div>

          <div className="mode-group">
            {(Object.keys(outputModeLabels) as OutputMode[]).map((mode) => (
              <button
                key={mode}
                type="button"
                className={form.outputMode === mode ? 'mode active' : 'mode'}
                onClick={() => updateForm('outputMode', mode)}
              >
                {outputModeLabels[mode]}
              </button>
            ))}
          </div>

          {error && <p className="error-text">{error}</p>}
          <button className="primary-button" disabled={isSubmitting} type="submit">
            {isSubmitting ? '提交中...' : '生成视频'}
          </button>
        </form>

        <section className="right-stack">
          <div className="card">
            <div className="section-title">
              <span>02</span>
              <div>
                <h2>任务状态</h2>
                <p>当前任务会自动轮询直到视频生成完成。</p>
              </div>
            </div>

            {activeJob ? (
              <JobDetail job={activeJob} />
            ) : (
              <p className="empty-state">还没有任务。请先上传图片并生成视频。</p>
            )}
          </div>

          <div className="card">
            <div className="section-title">
              <span>03</span>
              <div>
                <h2>历史任务</h2>
                <p>选择一个任务查看输入、输出和日志。</p>
              </div>
            </div>

            <div className="job-list">
              {jobs.map((job) => (
                <button
                  key={job.jobId}
                  className={job.jobId === activeJob?.jobId ? 'job-item active' : 'job-item'}
                  onClick={() => setActiveJobId(job.jobId)}
                  type="button"
                >
                  <strong>{job.jobId}</strong>
                  <span>{statusLabels[job.status]}</span>
                </button>
              ))}
            </div>
          </div>
        </section>
      </section>
    </main>
  );
}

function JobDetail({ job }: { job: JobRecord }) {
  return (
    <div className="job-detail">
      <div className="status-row">
        <strong>{statusLabels[job.status]}</strong>
        <span>{new Date(job.updatedAt).toLocaleString()}</span>
      </div>

      <div className="stage-list">
        {job.stages.map((stage) => (
          <div key={stage.key} className={`stage ${stage.status}`}>
            <span className="stage-dot" />
            <div>
              <strong>{stage.title}</strong>
              <p>{stage.description}</p>
            </div>
          </div>
        ))}
      </div>

      <div className="preview-grid">
        <div>
          <h3>输入图片</h3>
          <img className="media-preview" src={absoluteMediaUrl(job.input.imageUrl)} alt="任务输入" />
        </div>
        <div>
          <h3>生成视频 / 预览</h3>
          {job.outputs.videoUrl ? (
            /\.(mp4|webm|mov)$/i.test(job.outputs.videoUrl) ? (
              <video className="media-preview" src={absoluteMediaUrl(job.outputs.videoUrl)} controls />
            ) : (
              <img className="media-preview" src={absoluteMediaUrl(job.outputs.videoUrl)} alt="视频预览占位" />
            )
          ) : (
            <div className="video-placeholder">等待视频生成...</div>
          )}
        </div>
      </div>

      <div className="asset-box">
        <h3>UE 阶段预留</h3>
        <p>目标目录：{job.outputs.ueTargetFolder}</p>
        <p>面部资产：{job.outputs.faceAssets.length ? job.outputs.faceAssets.join(', ') : '待接入'}</p>
        <p>身体资产：{job.outputs.bodyAssets.length ? job.outputs.bodyAssets.join(', ') : '待接入'}</p>
      </div>

      {job.error && <p className="error-text">{job.error}</p>}

      <details>
        <summary>任务日志</summary>
        <ul className="logs">
          {job.logs.map((log, index) => (
            <li key={`${log}-${index}`}>{log}</li>
          ))}
        </ul>
      </details>
    </div>
  );
}
