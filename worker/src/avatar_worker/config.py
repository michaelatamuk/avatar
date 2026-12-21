"""Worker configuration loaded from AVATAR_WORKER_* environment variables."""

from __future__ import annotations

from pathlib import Path

from pydantic_settings import BaseSettings, SettingsConfigDict


class WorkerSettings(BaseSettings):
    model_config = SettingsConfigDict(
        env_prefix="AVATAR_WORKER_",
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    host: str = "127.0.0.1"
    port: int = 8793
    token: str = ""

    # "auto" uses CUDA when nvidia-smi reports a GPU, otherwise CPU.
    device: str = "auto"

    stt_backend: str = "faster_whisper"
    stt_model: str = "large-v3"
    stt_compute_type: str = ""  # empty = float16 on GPU, int8 on CPU
    stt_language: str = ""  # empty = auto-detect

    tts_backend: str = "qwen3"
    tts_model: str = "Qwen/Qwen3-TTS-12Hz-1.7B-CustomVoice"
    tts_clone_model: str = "Qwen/Qwen3-TTS-12Hz-1.7B-Base"
    tts_speaker: str = "vivian"

    # Optional local image generation (Imagine app): diffusers pipeline, no cloud APIs.
    # image_backend: "diffusers" (default) or "none" to disable.
    image_backend: str = "diffusers"
    image_model: str = "stabilityai/sd-turbo"
    image_steps: int = 0  # 0 = auto (turbo/schnell 4, standard 24)
    image_guidance: float = -1.0  # < 0 = auto (turbo/schnell 0, standard 5)
    image_max_side: int = 1024

    # Optional local animation (Animate app): diffusers image-to-video, no cloud APIs.
    # animate_backend: "diffusers" (default) or "none" to disable.
    animate_backend: str = "diffusers"
    animate_model: str = "Lightricks/LTX-Video"
    animate_fps: int = 12
    animate_max_side: int = 768

    # Optional local vision (Look app): local image-text model, no cloud APIs.
    # vision_backend: "transformers" (default) or "none" to disable.
    vision_backend: str = "transformers"
    vision_model: str = "Qwen/Qwen2.5-VL-3B-Instruct"
    vision_max_new_tokens: int = 256
    vision_max_side: int = 1280

    # Optional local singing (Sing app): diffusers ACE-Step pipeline, no cloud APIs.
    # sing_backend: "diffusers" (default) or "none" to disable.
    sing_backend: str = "diffusers"
    sing_model: str = "ACE-Step/ACE-Step-v1-3.5B"
    sing_steps: int = 0  # 0 = auto (30)
    sing_max_duration: int = 90

    # Optional local sound effects (Sound app): diffusers text-to-audio, no cloud APIs.
    sound_backend: str = "diffusers"
    sound_model: str = "stabilityai/stable-audio-open-1.0"
    sound_steps: int = 0
    sound_max_duration: int = 30

    # Optional local enhancement (Enhance tool): diffusers upscaler, no cloud APIs.
    enhance_backend: str = "diffusers"
    enhance_model: str = "stabilityai/stable-diffusion-x4-upscaler"
    enhance_steps: int = 20
    enhance_max_side: int = 2048

    # Optional local background removal (Cutout tool): rembg, no cloud APIs.
    cutout_backend: str = "rembg"
    cutout_model: str = "u2net"

    # Optional local audio separation / denoise (Clean tool): demucs, no cloud APIs.
    clean_backend: str = "demucs"
    clean_model: str = "htdemucs"

    # Optional local voice conversion (Revoice/Karaoke): "pipeline" = local STT + cloned TTS.
    voice_convert_backend: str = "pipeline"
    voice_convert_model: str = "Plachtaa/seed-vc"
    voice_convert_max_seconds: int = 120

    # Local gesture clip animation (Gesture): "heuristic" = MediaPipe Pose landmarks + OpenCV warp.
    gesture_backend: str = "heuristic"
    gesture_module: str = "emage"
    gesture_model: str = "Local landmark gesture warp"

    # Optional local image-to-3D (Sculpt tool): TripoSR, no cloud APIs.
    # sculpt_backend: "triposr" (default) or "none" to disable.
    sculpt_backend: str = "triposr"
    sculpt_model: str = "stabilityai/TripoSR"

    # Optional local object removal / inpainting (Erase): disabled unless a module is installed.
    erase_backend: str = "lama"
    erase_module: str = "simple_lama_inpainting"
    erase_model: str = "LaMa"
    # Optional ProPainter checkout (inference_propainter.py + weights/*.pth) for optical-flow video erase.
    propainter_dir: str = ""
    propainter_model: str = "ProPainter"

    # Optional local OCR (Scan): RapidOCR (ONNX) + pypdfium2 for PDF page rendering.
    ocr_backend: str = "rapidocr"
    ocr_max_pages: int = 12

    # Optional local sketch-conditioned generation (Sketch): diffusers ControlNet + SD 1.5.
    sketch_backend: str = "diffusers"
    sketch_model: str = "stable-diffusion-v1-5/stable-diffusion-v1-5"
    sketch_controlnet_model: str = "lllyasviel/control_v11p_sd15_lineart"
    sketch_steps: int = 20
    sketch_guidance: float = 7.0
    sketch_max_side: int = 512

    # Optional local face signals (Sense face / Mirror): MediaPipe FaceLandmarker.
    sense_face_backend: str = "mediapipe"
    sense_face_model: str = ""
    sense_face_max_frames: int = 12
    sense_face_model_url: str = "https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task"
    sense_body_enabled: bool = True
    sense_hand_model_url: str = "https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task"
    sense_pose_model_url: str = "https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task"

    # Optional local audio emotion/prosody (Sense audio): transformers wav2vec2 classifier.
    sense_audio_backend: str = "transformers"
    sense_audio_model: str = "superb/wav2vec2-base-superb-er"
    sense_audio_max_seconds: int = 30

    # Optional local text translation (Dub): SeamlessM4T v2 via transformers.
    translate_backend: str = "seamless"

    # Optional local AI-generated image detector (Verify): transformers image classifier.
    verify_backend: str = "transformers"
    verify_model: str = "Organika/sdxl-detector"

    # Optional local phoneme pronunciation scoring: wav2vec2 phoneme CTC.
    pronounce_backend: str = "transformers"
    pronounce_model: str = "facebook/wav2vec2-lv-60-espeak-cv-ft"

    # Optional local acoustic speaker diarization: faster-whisper + speechbrain ECAPA.
    diarize_backend: str = "speechbrain"
    diarize_model: str = "speechbrain/spkrec-ecapa-voxceleb"

    # Optional local AI video restyle: frame-wise diffusers img2img + ffmpeg.
    restyle_backend: str = "diffusers"
    restyle_fps: int = 8
    restyle_max_frames: int = 72
    ffmpeg_path: str = ""

    # Optional local virtual try-on heuristic (cutout overlay + pose).
    dress_backend: str = "heuristic"

    # Local expression animation (Express): "heuristic" = MediaPipe landmarks + OpenCV warps.
    express_backend: str = "heuristic"
    express_module: str = "emo_engine"
    express_model: str = "Local landmark expression warp"

    # Local gaze adjustment (Gaze): "heuristic" = MediaPipe iris landmarks + OpenCV warp.
    gaze_backend: str = "heuristic"
    gaze_module: str = "deepvog"
    gaze_model: str = "Local geometric gaze warp"

    # Local turn-based Qwen2.5-Omni multimodal model (Duplex / Omni); not full-duplex streaming.
    omni_backend: str = "qwen25_omni"
    omni_module: str = "qwen_omni"
    omni_model: str = "Qwen/Qwen2.5-Omni-7B"

    # Optional local streaming speech translation (Interpreter): disabled unless a module is installed.
    interpreter_backend: str = "seamless_streaming"
    interpreter_module: str = "seamless_streaming"
    interpreter_model: str = "SeamlessStreaming"

    # Local 2.5D avatar animation heuristic (Avatar 3D): MediaPipe landmarks + OpenCV + ffmpeg.
    avatar3d_backend: str = "heuristic"
    avatar3d_module: str = "avatar3d_engine"
    avatar3d_model: str = "Local 2.5D avatar animation"

    # Local depth-based 3D point-cloud reconstruction (Capture): Depth Anything V2 + trimesh.
    capture_backend: str = "depth"
    capture_model: str = "depth-anything/Depth-Anything-V2-Small-hf"

    # Local neural relighting (Relight): IC-Light SD1.5 offset checkpoint merged onto an SD1.5 base.
    relight_backend: str = "iclight"
    relight_dir: str = ""
    relight_base_model: str = "stable-diffusion-v1-5/stable-diffusion-v1-5"
    relight_model: str = "IC-Light SD1.5 fc"
    relight_steps: int = 20
    relight_strength: float = 0.55
    relight_max_px: int = 768

    max_audio_bytes: int = 25 * 1024 * 1024
    max_tts_chars: int = 2000
    preload: bool = False
    preload_extended: bool = False

    # Optional MuseTalk lip-sync runner (separate Python env under third_party/MuseTalk)
    musetalk_dir: str = ""
    musetalk_python: str = ""
    musetalk_fps: int = 25
    musetalk_timeout_seconds: int = 300
    # Preferred: URL of the persistent MuseTalk server (deploy/avatar-musetalk-start.sh).
    # When empty, the worker falls back to spawning scripts.realtime_inference per render.
    musetalk_server_url: str = ""
    # Burn the visible AI-generated label into rendered video frames (plan F10/D3).
    burn_in_label: bool = True
    label_text: str = "AI-generated content"
    label_font: str = ""
    # Default output framing: original | 16:9 | 9:16 (per-request aspect can override).
    video_aspect: str = "original"

    hf_home: Path | None = None
    cache_dir: Path | None = None

    def resolved_device(self) -> str:
        if self.device != "auto":
            return self.device
        import shutil
        import subprocess

        nvidia_smi = shutil.which("nvidia-smi")
        if not nvidia_smi:
            return "cpu"
        try:
            probe = subprocess.run(
                [nvidia_smi, "--query-gpu=name", "--format=csv,noheader"],
                capture_output=True,
                text=True,
                timeout=5,
                check=False,
            )
        except (OSError, subprocess.SubprocessError):
            return "cpu"
        return "cuda" if probe.returncode == 0 and probe.stdout.strip() else "cpu"

    # Optional local speech/text translation (Dub Studio): SeamlessM4T via transformers.
    translate_model: str = "facebook/seamless-m4t-v2-large"
