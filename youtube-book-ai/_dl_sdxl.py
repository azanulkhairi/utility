import torch
from diffusers import StableDiffusionXLPipeline
print("DL start", flush=True)
pipe = StableDiffusionXLPipeline.from_pretrained(
    "stabilityai/stable-diffusion-xl-base-1.0",
    torch_dtype=torch.float16,
    variant="fp16",
    use_safetensors=True,
)
print("DL DONE", flush=True)
