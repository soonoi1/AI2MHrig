# 即梦 CLI 接入说明

当前第一阶段默认使用 `VIDEO_PROVIDER=mock`，这样即使即梦 CLI 参数尚未完全确认，也可以完整验证：

```text
Web 上传图片 -> 创建任务 -> 后端生成结果 -> 前端轮询 -> 预览输出
```

## 切换真实即梦 CLI

1. 先按即梦官方方式安装 CLI：

```bash
curl -s https://jimeng.jianying.com/cli | bash
```

2. 复制环境变量文件：

```bash
cp .env.example .env
```

3. 修改 `.env`：

```bash
VIDEO_PROVIDER=jimeng
JIMENG_CLI_PATH=jimeng
JIMENG_SHELL=bash
JIMENG_TIMEOUT_MS=1800000
```

4. 根据真实 CLI 参数调整：

```text
apps/server/src/adapters/jimengAdapter.ts
```

当前 adapter 预设命令形态为：

```bash
jimeng generate \
  --image <imagePath> \
  --prompt <prompt> \
  --duration <seconds> \
  --resolution <resolution> \
  --output <jobVideoDir>
```

如果即梦 CLI 实际参数不同，只需要改这个 adapter，不需要改 Web UI 或任务系统。

## 输出约定

Jimeng adapter 目前会在任务视频目录中查找以下扩展名：

```text
.mp4
.mov
.webm
```

找到后会写入任务输出：

```json
{
  "videoPath": "storage/videos/{jobId}/output.mp4",
  "videoUrl": "/media/videos/{jobId}/output.mp4"
}
```
