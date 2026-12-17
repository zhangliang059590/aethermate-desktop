import os
import sys
import time
import torch
from PIL import Image

BASE_DIR = "/Users/zhangliang11/.gemini/antigravity/scratch/desk-companion"
sys.path.insert(0, os.path.join(BASE_DIR, "Hunyuan3D-2"))

from hy3dgen.shapegen import (
    Hunyuan3DDiTFlowMatchingPipeline,
    FloaterRemover,
    DegenerateFaceRemover,
)

BUILD_DIR = os.path.join(BASE_DIR, "assets", "morgan_3d_build")
front_img = Image.open(os.path.join(BUILD_DIR, "morgan_front_2k.png")).convert("RGBA")
back_img = Image.open(os.path.join(BUILD_DIR, "morgan_back_2k.png")).convert("RGBA")

device = "mps" if torch.backends.mps.is_available() else "cpu"
torch.manual_seed(42)

def run_with_dtype(dt):
    print(f"[1/3] Loading tencent/Hunyuan3D-2mv (hunyuan3d-dit-v2-mv-turbo) on {device} ({dt})...")
    t0 = time.time()
    pipe = Hunyuan3DDiTFlowMatchingPipeline.from_pretrained(
        "tencent/Hunyuan3D-2mv",
        subfolder="hunyuan3d-dit-v2-mv-turbo",
        use_safetensors=True,
        variant="fp16",
        device=device,
        dtype=dt,
    )
    pipe.enable_flashvdm(mc_algo="mc")
    print(f"[1/3] Model loaded in {time.time() - t0:.1f}s")

    print("[2/3] Reconstructing multi-view 3D Morgan mesh (front + back simultaneous conditioning)...")
    t1 = time.time()
    m = pipe(
        image={"front": front_img, "back": back_img},
        num_inference_steps=8,
        octree_resolution=288,
        mc_algo="mc",
        num_chunks=8000,
    )[0]
    print(f"[2/3] Raw mesh generated in {time.time() - t1:.1f}s: vertices={len(m.vertices)}, faces={len(m.faces)}")
    return m

mesh = run_with_dtype(torch.float16)
if mesh is None or len(mesh.vertices) < 500:
    print("[warn] float16 on MPS yielded sparse/NaN mesh; retrying in float32...")
    torch.mps.empty_cache()
    mesh = run_with_dtype(torch.float32)

print("[3/3] Cleaning floaters and degenerate faces...")
mesh = FloaterRemover()(mesh)
mesh = DegenerateFaceRemover()(mesh)
out_glb = os.path.join(BUILD_DIR, "morgan_raw_mesh.glb")
mesh.export(out_glb)
print(f"[3/3] Saved {out_glb}: vertices={len(mesh.vertices)}, faces={len(mesh.faces)}, bounds={mesh.bounds.tolist()}")
