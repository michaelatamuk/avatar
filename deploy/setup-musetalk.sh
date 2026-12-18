#!/usr/bin/env bash
# Install MuseTalk 1.5 for Avatar lip-sync video replies into third_party/MuseTalk.
# Needs Python 3.10 (MuseTalk's pinned torch 2.0.1 stack), git, curl and network access.
# Qwen3-TTS and faster-whisper stay in the main worker venv; only lip-sync uses this env.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
MUSE_DIR="${AVATAR_MUSETALK_DIR:-$ROOT/third_party/MuseTalk}"
PYTHON_BIN="${AVATAR_MUSETALK_PYTHON:-/usr/bin/python3.10}"
UV="${UV_BIN:-uv}"

mkdir -p "$(dirname "$MUSE_DIR")"
if [ ! -d "$MUSE_DIR/.git" ]; then
  git clone --depth 1 https://github.com/TMElyralab/MuseTalk.git "$MUSE_DIR"
fi
cd "$MUSE_DIR"

if [ ! -x ".venv/bin/python" ]; then
  "$UV" venv .venv --python "$PYTHON_BIN"
fi
UV_PIP=("$UV" pip install --python .venv/bin/python)

"${UV_PIP[@]}" torch==2.0.1 torchvision==0.15.2 torchaudio==2.0.2 \
  --index-url https://download.pytorch.org/whl/cu118
"${UV_PIP[@]}" diffusers==0.30.2 accelerate==0.28.0 numpy==1.23.5 \
  opencv-python==4.9.0.80 soundfile==0.12.1 transformers==4.39.2 \
  huggingface_hub==0.30.2 librosa==0.11.0 einops==0.8.1 gdown requests \
  'imageio[ffmpeg]' omegaconf ffmpeg-python moviepy openmim
"${UV_PIP[@]}" pip 'setuptools==69.5.1' wheel

# chumpy (mmpose dependency) imports pip during its legacy setup; build it without isolation.
.venv/bin/python -m pip install --no-build-isolation chumpy==0.70
.venv/bin/python -m mim install mmengine
.venv/bin/python -m mim install 'mmcv==2.0.1'
.venv/bin/python -m mim install 'mmdet==3.1.0'
.venv/bin/python -m mim install 'mmpose==1.1.0'
"${UV_PIP[@]}" 'fastapi>=0.115,<1' 'uvicorn[standard]>=0.30,<1' python-multipart

mkdir -p models/musetalkV15 models/syncnet models/dwpose models/face-parse-bisent \
  models/sd-vae models/whisper ffmpeg-static
export PATH="$PWD/.venv/bin:$PATH"
huggingface-cli download TMElyralab/MuseTalk --local-dir models \
  --include "musetalkV15/musetalk.json" "musetalkV15/unet.pth"
huggingface-cli download stabilityai/sd-vae-ft-mse --local-dir models/sd-vae \
  --include "config.json" "diffusion_pytorch_model.bin"
huggingface-cli download openai/whisper-tiny --local-dir models/whisper \
  --include "config.json" "pytorch_model.bin" "preprocessor_config.json"
huggingface-cli download yzd-v/DWPose --local-dir models/dwpose \
  --include "dw-ll_ucoco_384.pth"
huggingface-cli download ByteDance/LatentSync --local-dir models/syncnet \
  --include "latentsync_syncnet.pt"
gdown 'https://drive.google.com/uc?id=154JgKpzCPW82qINcVieuPH3fZ2e0P812' \
  -O models/face-parse-bisent/79999_iter.pth
curl -L --fail --silent --show-error \
  https://download.pytorch.org/models/resnet18-5c106cde.pth \
  -o models/face-parse-bisent/resnet18-5c106cde.pth

ln -sf "$(.venv/bin/python -c 'import imageio_ffmpeg; print(imageio_ffmpeg.get_ffmpeg_exe())')" \
  ffmpeg-static/ffmpeg
echo "MuseTalk installed in $MUSE_DIR"
