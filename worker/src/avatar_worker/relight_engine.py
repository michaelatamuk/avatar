"""Local IC-Light SD1.5 relighting engine.

Loads an IC-Light offset checkpoint (``iclight_sd15_fc.safetensors``) merged onto an SD1.5
base UNet, then runs a single img2img pass conditioned on the uploaded image latent. Everything
runs on the local worker; no cloud API is called.
"""

from __future__ import annotations

import importlib.util
import io
import threading
from pathlib import Path
from typing import Any

from avatar_worker.config import WorkerSettings
from avatar_worker.engines import EngineError

RELTIGHT_PROMPTS: dict[str, str] = {
    "warm": "warm golden sunlight from the left, cozy soft atmosphere",
    "cool": "cool blue window light, soft cinematic illumination",
    "golden": "golden hour sunlight, warm rim light, glowing highlights",
    "soft-studio": "soft studio lighting, even softbox light, gentle shadows",
    "noir": "dramatic black and white film noir lighting, high contrast, hard shadows",
}
DEFAULT_NEGATIVE = "low quality, blurry, distorted, deformed, watermark, text, oversaturated"


class ICLightEngine:
    """Lazy IC-Light SD1.5 relight engine for the worker."""

    def __init__(self, settings: WorkerSettings) -> None:
        self.settings = settings
        self.model_name = getattr(settings, "relight_model", "IC-Light SD1.5 fc")
        self.device = settings.resolved_device()
        self._lock = threading.Lock()
        self._state: dict[str, Any] | None = None

    def _root(self) -> Path | None:
        configured = str(getattr(self.settings, "relight_dir", "") or "").strip()
        candidates: list[Path] = []
        if configured:
            candidates.append(Path(configured))
        candidates.append(Path(__file__).resolve().parents[3] / "third_party" / "IC-Light")
        for root in candidates:
            if (root / "models" / "iclight_sd15_fc.safetensors").is_file():
                return root
        return None

    def _base_model(self) -> str:
        return str(getattr(self.settings, "relight_base_model", "") or "stable-diffusion-v1-5/stable-diffusion-v1-5").strip()

    def _model_weights_present(self) -> bool:
        base = self._base_model()
        if Path(base).is_dir():
            return True
        try:
            from huggingface_hub import try_to_load_from_cache

            cached = try_to_load_from_cache(base, "model_index.json")
            return isinstance(cached, str) and Path(cached).is_file()
        except Exception:
            return False

    def available(self) -> bool:
        backend = str(getattr(self.settings, "relight_backend", "iclight") or "iclight").strip().lower()
        if backend in {"", "none", "off", "disabled"}:
            return False
        if self._root() is None:
            return False
        for name in ("torch", "diffusers", "transformers", "safetensors", "PIL"):
            if importlib.util.find_spec(name) is None:
                return False
        return self._model_weights_present()

    def _get_pipeline(self) -> dict[str, Any]:
        if self._state is not None:
            return self._state
        root = self._root()
        if root is None:
            raise EngineError("IC-Light checkpoint is not installed on this worker")
        try:
            import safetensors.torch as sf
            import torch
            from diffusers import (
                AutoencoderKL,
                DPMSolverMultistepScheduler,
                StableDiffusionImg2ImgPipeline,
                StableDiffusionPipeline,
                UNet2DConditionModel,
            )
            from diffusers.models.attention_processor import AttnProcessor2_0
            from transformers import CLIPTextModel, CLIPTokenizer
        except Exception as exc:
            raise EngineError("IC-Light needs torch, diffusers, transformers and safetensors") from exc
        try:
            with torch.no_grad():
                base = self._base_model()
                tokenizer = CLIPTokenizer.from_pretrained(base, subfolder="tokenizer")
                text_encoder = CLIPTextModel.from_pretrained(base, subfolder="text_encoder")
                vae = AutoencoderKL.from_pretrained(base, subfolder="vae")
                unet = UNet2DConditionModel.from_pretrained(base, subfolder="unet")
                new_conv_in = torch.nn.Conv2d(
                    8,
                    unet.conv_in.out_channels,
                    unet.conv_in.kernel_size,
                    unet.conv_in.stride,
                    unet.conv_in.padding,
                )
                new_conv_in.weight.zero_()
                new_conv_in.weight[:, :4, :, :].copy_(unet.conv_in.weight)
                new_conv_in.bias = unet.conv_in.bias
                unet.conv_in = new_conv_in
                original_forward = unet.forward

                def hooked_forward(sample: Any, timestep: Any, encoder_hidden_states: Any, **kwargs: Any) -> Any:
                    cross = kwargs.get("cross_attention_kwargs") or {}
                    c_concat = cross.get("concat_conds")
                    if c_concat is None:
                        c_concat = torch.zeros(
                            (sample.shape[0], 4, sample.shape[2], sample.shape[3]),
                            device=sample.device,
                            dtype=sample.dtype,
                        )
                    c_concat = c_concat.to(device=sample.device, dtype=sample.dtype)
                    c_concat = torch.cat([c_concat] * (sample.shape[0] // c_concat.shape[0]), dim=0)
                    kwargs["cross_attention_kwargs"] = {}
                    return original_forward(torch.cat([sample, c_concat], dim=1), timestep, encoder_hidden_states, **kwargs)

                unet_any: Any = unet
                unet_any.forward = hooked_forward
                offset = sf.load_file(str(root / "models" / "iclight_sd15_fc.safetensors"))
                origin = unet_any.state_dict()
                missing = [key for key in origin if key not in offset]
                if missing:
                    raise EngineError(f"IC-Light checkpoint is missing {len(missing)} UNet keys")
                merged = {key: origin[key] + offset[key] for key in origin}
                unet_any.load_state_dict(merged, strict=True)
                del offset, origin, merged
            device = torch.device(self.device if self.device.startswith("cuda") and torch.cuda.is_available() else "cpu")
            dtype = torch.float16 if device.type == "cuda" else torch.float32
            text_encoder_any: Any = text_encoder
            vae_any: Any = vae
            unet_any = unet
            text_encoder_any = text_encoder_any.to(device=device, dtype=dtype)
            vae_any = vae_any.to(device=device, dtype=dtype)
            unet_any = unet_any.to(device=device, dtype=dtype)
            try:
                unet_any.set_attn_processor(AttnProcessor2_0())
                vae_any.set_attn_processor(AttnProcessor2_0())
            except Exception:
                pass
            scheduler = DPMSolverMultistepScheduler(
                num_train_timesteps=1000,
                beta_start=0.00085,
                beta_end=0.012,
                algorithm_type="sde-dpmsolver++",
                use_karras_sigmas=True,
                steps_offset=1,
            )
            t2i = StableDiffusionPipeline(
                vae=vae,
                text_encoder=text_encoder,
                tokenizer=tokenizer,
                unet=unet,
                scheduler=scheduler,
                safety_checker=None,
                requires_safety_checker=False,
                feature_extractor=None,
                image_encoder=None,
            )
            i2i = StableDiffusionImg2ImgPipeline(
                vae=vae,
                text_encoder=text_encoder,
                tokenizer=tokenizer,
                unet=unet,
                scheduler=scheduler,
                safety_checker=None,
                requires_safety_checker=False,
                feature_extractor=None,
                image_encoder=None,
            )
            self._state = {"i2i": i2i, "t2i": t2i, "vae": vae, "device": device, "dtype": dtype, "torch": torch}
            return self._state
        except EngineError:
            raise
        except Exception as exc:
            raise EngineError(f"Failed to load IC-Light model: {exc.__class__.__name__}") from exc

    def relight(
        self,
        image_bytes: bytes,
        *,
        preset: str = "warm",
        prompt: str = "",
        negative_prompt: str = "",
        steps: int = 20,
        strength: float = 0.55,
        seed: int = 42,
    ) -> bytes:
        if not self.available():
            raise EngineError("IC-Light relight is not available on this worker")
        from PIL import Image as PILImage

        try:
            with PILImage.open(io.BytesIO(image_bytes)) as source:
                source.load()
                image = source.convert("RGB")
        except Exception as exc:
            raise EngineError("Image is not a readable picture") from exc
        preset_id = (preset or "warm").strip().lower()
        text = (prompt or "").strip() or RELTIGHT_PROMPTS.get(preset_id, RELTIGHT_PROMPTS["warm"])
        negative = (negative_prompt or "").strip() or DEFAULT_NEGATIVE
        max_px = int(getattr(self.settings, "relight_max_px", 768) or 768)
        max_px = max(256, min(1024, max_px))
        width, height = image.size
        scale = min(1.0, max_px / max(width, height))
        target_w = max(256, int(round(width * scale / 64.0)) * 64)
        target_h = max(256, int(round(height * scale / 64.0)) * 64)
        resized = image.resize((target_w, target_h), PILImage.Resampling.LANCZOS)
        with self._lock:
            state = self._get_pipeline()
            torch = state["torch"]
            vae = state["vae"]
            device = state["device"]
            state["dtype"]
            i2i = state["i2i"]
            try:
                import numpy as np

                fg = np.asarray(resized, dtype=np.float32) / 127.5 - 1.0
                fg_tensor = torch.from_numpy(fg).permute(2, 0, 1).unsqueeze(0).to(device=vae.device, dtype=vae.dtype)
                with torch.no_grad():
                    concat_conds = vae.encode(fg_tensor).latent_dist.mode() * vae.config.scaling_factor
                    generator = torch.Generator(device=device).manual_seed(int(seed))
                    result = i2i(
                        prompt=text,
                        negative_prompt=negative,
                        image=resized,
                        strength=max(0.15, min(0.95, float(strength))),
                        num_inference_steps=max(4, int(steps)),
                        guidance_scale=2.5,
                        generator=generator,
                        cross_attention_kwargs={"concat_conds": concat_conds},
                    ).images[0]
                buffer = io.BytesIO()
                result.convert("RGB").save(buffer, format="PNG")
                return buffer.getvalue()
            except EngineError:
                raise
            except Exception as exc:
                raise EngineError(f"IC-Light relight failed: {exc.__class__.__name__}") from exc
