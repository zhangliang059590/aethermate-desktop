import bpy
import bmesh
import math
import os
import numpy as np
from mathutils import Vector, Matrix, Euler

SCRATCH_PARTS = "/Users/zhangliang11/.gemini/antigravity/brain/6d1f0fac-e2ea-43f8-8525-aae318ac0ace/scratch/vrm_parts"
WORK_TEX_DIR = "/Users/zhangliang11/.gemini/antigravity/brain/6d1f0fac-e2ea-43f8-8525-aae318ac0ace/scratch/morgan_vrm_1to1"
PROJECT_DIR = "/Users/zhangliang11/.gemini/antigravity/scratch/desk-companion"
OUT_VRM = os.path.join(PROJECT_DIR, "assets", "morgan_3d.vrm")

os.makedirs(WORK_TEX_DIR, exist_ok=True)
bpy.ops.preferences.addon_enable(module="bl_ext.user_default.vrm")


def get_img_arr_topdown(bl_img):
    w, h = bl_img.size[0], bl_img.size[1]
    buf = np.empty(w * h * 4, dtype=np.float32)
    bl_img.pixels.foreach_get(buf)
    return buf.reshape((h, w, 4))[::-1].copy() * 255.0


def save_arr_as_bl_img(arr255, tag, colorspace="sRGB"):
    h, w, _ = arr255.shape
    tmp_img = bpy.data.images.new(f"_tmp_{tag}", width=w, height=h, alpha=True)
    norm = np.clip(arr255 / 255.0, 0.0, 1.0).astype(np.float32)[::-1]
    tmp_img.pixels.foreach_set(norm.ravel())
    out_p = os.path.join(WORK_TEX_DIR, f"{tag}.png")
    tmp_img.filepath_raw = out_p
    tmp_img.file_format = "PNG"
    tmp_img.save()
    bpy.data.images.remove(tmp_img)

    loaded = bpy.data.images.load(out_p)
    loaded.colorspace_settings.name = colorspace
    loaded.pack()
    return loaded


def set_mtoon_tex(
    mat,
    new_img,
    shade_rgb=(0.84, 0.87, 0.93),
    lit_rgb=(1.0, 1.0, 1.0, 1.0),
    cutout=False,
    double_sided=False,
    outline_px=0.00085,
    outline_rgb=(0.30, 0.34, 0.42),
):
    """Assign texture strictly to THIS material (no user_remap!), strip matcap/rim tint, and set crisp anime cel outline."""
    m1 = mat.vrm_addon_extension.mtoon1
    m1.enabled = True
    ext = m1.extensions.vrmc_materials_mtoon
    m1.pbr_metallic_roughness.base_color_texture.index.source = new_img
    ext.shade_multiply_texture.index.source = new_img
    m1.pbr_metallic_roughness.base_color_factor = lit_rgb
    ext.shade_color_factor = shade_rgb
    ext.matcap_texture.index.source = None
    ext.matcap_factor = (0.0, 0.0, 0.0)
    ext.rim_multiply_texture.index.source = None
    ext.parametric_rim_color_factor = (0.0, 0.0, 0.0)
    m1.emissive_texture.index.source = None
    m1.emissive_factor = (0.0, 0.0, 0.0)
    m1.double_sided = double_sided
    if outline_px > 0:
        ext.outline_width_mode = "worldCoordinates"
        ext.outline_width_factor = outline_px
        ext.outline_color_factor = outline_rgb
    else:
        ext.outline_width_mode = "none"
        ext.outline_width_factor = 0.0
    if cutout:
        m1.alpha_mode = "MASK"
        m1.alpha_cutoff = 0.5
    else:
        if m1.alpha_mode == "MASK":
            m1.alpha_mode = "OPAQUE"


def rasterize_uv_to_world_xyz(mesh_obj, mat_slot_idx, res=1024):
    """Build (res, res, 3) top-down world XYZ map + valid mask for every texel of a material's UV layout."""
    dg = bpy.context.evaluated_depsgraph_get()
    ev = mesh_obj.evaluated_get(dg).to_mesh()
    ev.transform(mesh_obj.matrix_world)
    ev.calc_loop_triangles()
    uv_layer = ev.uv_layers.active.data

    xyz_map = np.zeros((res, res, 3), dtype=np.float32)
    valid = np.zeros((res, res), dtype=bool)

    verts = np.array([v.co[:] for v in ev.vertices], dtype=np.float32)
    for tri in ev.loop_triangles:
        if mat_slot_idx is not None and tri.material_index != mat_slot_idx:
            continue
        l0, l1, l2 = tri.loops
        uv0 = uv_layer[l0].uv
        uv1 = uv_layer[l1].uv
        uv2 = uv_layer[l2].uv
        p0, p1, p2 = verts[tri.vertices[0]], verts[tri.vertices[1]], verts[tri.vertices[2]]

        x0, y0 = uv0[0] * (res - 1), (1.0 - uv0[1]) * (res - 1)
        x1, y1 = uv1[0] * (res - 1), (1.0 - uv1[1]) * (res - 1)
        x2, y2 = uv2[0] * (res - 1), (1.0 - uv2[1]) * (res - 1)

        min_x = max(0, int(math.floor(min(x0, x1, x2))) - 2)
        max_x = min(res - 1, int(math.ceil(max(x0, x1, x2))) + 2)
        min_y = max(0, int(math.floor(min(y0, y1, y2))) - 2)
        max_y = min(res - 1, int(math.ceil(max(y0, y1, y2))) + 2)
        if max_x < min_x or max_y < min_y:
            continue

        denom = (y1 - y2) * (x0 - x2) + (x2 - x1) * (y0 - y2)
        if abs(denom) < 1e-8:
            continue

        gx, gy = np.meshgrid(
            np.arange(min_x, max_x + 1, dtype=np.float32),
            np.arange(min_y, max_y + 1, dtype=np.float32),
        )
        w0 = ((y1 - y2) * (gx - x2) + (x2 - x1) * (gy - y2)) / denom
        w1 = ((y2 - y0) * (gx - x2) + (x0 - x2) * (gy - y2)) / denom
        w2 = 1.0 - w0 - w1
        inside = (w0 >= -0.07) & (w1 >= -0.07) & (w2 >= -0.07)
        if not np.any(inside):
            continue

        cw0 = np.clip(w0, 0.0, 1.0)
        cw1 = np.clip(w1, 0.0, 1.0)
        cw2 = np.clip(w2, 0.0, 1.0)
        s_w = np.maximum(1e-6, cw0 + cw1 + cw2)[..., None]
        pts = (cw0[..., None] * p0 + cw1[..., None] * p1 + cw2[..., None] * p2) / s_w

        sub_xyz = xyz_map[min_y : max_y + 1, min_x : max_x + 1]
        sub_val = valid[min_y : max_y + 1, min_x : max_x + 1]
        sub_xyz[inside] = pts[inside]
        sub_val[inside] = True

    mesh_obj.evaluated_get(dg).to_mesh_clear()
    return xyz_map, valid


def recolor_hair_to_morgan_silver(arr):
    """Crisp Takeuchi platinum-silver hair with distinct cool slate-celadon strand creases so bangs & locks pop against pale skin!"""
    rgb = arr[..., :3]
    alpha = arr[..., 3:4]
    lum = (0.299 * rgb[..., 0] + 0.587 * rgb[..., 1] + 0.114 * rgb[..., 2]) / 255.0
    s = np.clip((lum - 0.16) / 0.72, 0.0, 1.0) ** 0.75
    # Add fine vertical anime strand lineart variation across X so custom hair strips show rich silky strand definition!
    h, w, _ = arr.shape
    ux = np.linspace(0.0, 1.0, w, dtype=np.float32)[None, :]
    strand_rib = 0.5 + 0.5 * np.sin(ux * math.pi * 18.0)
    s = np.clip(s * 0.84 + strand_rib * 0.16, 0.0, 1.0)
    # Darken outer 6% edges of each hair strip subtly for crisp anime lock separation!
    edge_dark = np.minimum(ux / 0.07, (1.0 - ux) / 0.07)
    edge_f = np.clip(edge_dark, 0.0, 1.0)
    r = (196.0 + s * 52.0) * (0.86 + 0.14 * edge_f)
    g = (204.0 + s * 46.0) * (0.87 + 0.13 * edge_f)
    b = (216.0 + s * 36.0) * (0.89 + 0.11 * edge_f)
    return np.concatenate([np.stack([r, g, b], axis=-1), alpha], axis=-1)


print("=== [1/5] Extracting High-Res Platinum-Silver Hair Strand Texture from 23.vrm ===")
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.preferences.addon_enable(module="bl_ext.user_default.vrm")
bpy.ops.import_scene.vrm(filepath=os.path.join(SCRATCH_PARTS, "23.vrm"))
hair23 = [o for o in bpy.data.objects if o.type == "MESH" and "Hair" in o.name][0]
h_src = hair23.material_slots[0].material.vrm_addon_extension.mtoon1.pbr_metallic_roughness.base_color_texture.index.source
silver_strand_path = save_arr_as_bl_img(recolor_hair_to_morgan_silver(get_img_arr_topdown(h_src)), "hi_silver_strand").filepath

print("=== [2/5] Loading 7.5-Head Mature Female Base 6.vrm & Sculpting Slender Takeuchi Saberface ===")
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.preferences.addon_enable(module="bl_ext.user_default.vrm")
bpy.ops.import_scene.vrm(filepath=os.path.join(SCRATCH_PARTS, "6.vrm"))

for o in list(bpy.data.objects):
    if o.type == "MESH" and o.name == "Cube":
        bpy.data.objects.remove(o, do_unlink=True)

arm = [o for o in bpy.data.objects if o.type == "ARMATURE"][0]
body = [o for o in bpy.data.objects if o.type == "MESH" and "Body" in o.name][0]
face = [o for o in bpy.data.objects if o.type == "MESH" and "Face" in o.name][0]
hair = [o for o in bpy.data.objects if o.type == "MESH" and "Hair" in o.name][0]

# --- A. Sculpt Slender Adult Takeuchi Saberface Proportions on Face + Matching Skull Width on Hair/Body ---
# 6.vrm's default head/cheeks are slightly wide horizontally; narrowing head X by 9% + sharp V-jaw taper gives Takeuchi's regal oval-V face!
HEAD_X_SCALE = 0.91

if face.data.shape_keys:
    kb = face.data.shape_keys.key_blocks
    basis = kb["Basis"]
    eye_angry = kb.get("Fcl_EYE_Angry")
    brw_angry = kb.get("Fcl_BRW_Angry")
    eye_close = kb.get("Fcl_EYE_Close")
    mth_angry = kb.get("Fcl_MTH_Angry")
    n_v = len(basis.data)
    deltas = [Vector((0.0, 0.0, 0.0)) for _ in range(n_v)]
    for i in range(n_v):
        co = basis.data[i].co
        d = Vector((0.0, 0.0, 0.0))
        if eye_angry:
            d += (eye_angry.data[i].co - co) * 0.54
        if eye_close:
            d += (eye_close.data[i].co - co) * 0.15
        if brw_angry:
            d += (brw_angry.data[i].co - co) * 0.35
        if mth_angry:
            d += (mth_angry.data[i].co - co) * 0.20

        # Overall slender adult head width (91% X) + pronounced Takeuchi V-chin taper below cheekbones (z < 1.505)
        jaw_taper = 0.0
        if co.z < 1.505:
            t_jaw = max(0.0, min(1.0, (1.505 - co.z) / 0.090))
            jaw_taper = 0.185 * (t_jaw ** 0.82)
        target_x_scale = HEAD_X_SCALE * (1.0 - jaw_taper)
        d.x += co.x * (target_x_scale - 1.0)

        # Subtle chin point elongation for adult facial ratio
        if co.z < 1.434 and abs(co.x) < 0.032:
            d.z -= 0.0055 * (1.0 - abs(co.x) / 0.032)
        # Slightly narrow vertical eye opening around z=1.504 for cool aristocratic adult eyes
        if 1.475 < co.z < 1.535 and co.y < -0.035:
            d.z += -(co.z - 1.504) * 0.15
        deltas[i] = d
    for key in kb:
        for i in range(n_v):
            key.data[i].co += deltas[i]

# Also narrow HairBack skull cap on Body above z=1.41 by HEAD_X_SCALE so skull cap fits narrowed face seamlessly!
for v in body.data.vertices:
    if v.co.z > 1.415:
        t_h = min(1.0, (v.co.z - 1.415) / 0.045)
        v.co.x *= (1.0 - t_h) + t_h * HEAD_X_SCALE

# --- B. Native 1024px Face UV Textures (Fast, Sharp, Zero 4K Bloat!) ---
for slot_i, ms in enumerate(face.material_slots):
    mat = ms.material
    if not mat:
        continue
    mn = mat.name
    src = mat.vrm_addon_extension.mtoon1.pbr_metallic_roughness.base_color_texture.index.source
    if not src:
        continue
    hi = get_img_arr_topdown(src)

    if "Face_00_SKIN" in mn:
        h_f, w_f, _ = hi.shape
        f_xyz, f_val = rasterize_uv_to_world_xyz(face, slot_i, res=h_f)
        FX, FY, FZ = f_xyz[..., 0], f_xyz[..., 1], f_xyz[..., 2]

        yy, xx = np.mgrid[0:h_f, 0:w_f]
        in_mouth_uv = (xx > w_f * 0.42) & (xx < w_f * 0.58) & (yy > h_f * 0.70) & (yy < h_f * 0.90)
        in_eyes_uv = (yy > h_f * 0.46) & (yy < h_f * 0.68) & (xx > w_f * 0.22) & (xx < w_f * 0.78)
        cheek_mask = (~in_mouth_uv) & (~in_eyes_uv)

        # Warm-ivory porcelain anime skin (#fdf2ee) so cool silver hair (#dce3ee) contrasts clearly against her face!
        hi[..., 0] = np.where(cheek_mask, 253.0, np.clip(hi[..., 0] * 1.02 + 4, 0, 255))
        hi[..., 1] = np.where(cheek_mask, 241.0, np.clip(hi[..., 1] * 1.03 + 6, 0, 255))
        hi[..., 2] = np.where(cheek_mask, 237.0, np.clip(hi[..., 2] * 1.05 + 10, 0, 255))

        # Crisp Takeuchi vertical nose shadow mark & calm mouth definition
        nose_mark = f_val & (FY < -0.078) & (FX >= -0.0012) & (FX <= 0.0045) & (FZ >= 1.471) & (FZ <= 1.487)
        hi[nose_mark, :3] = [184.0, 158.0, 160.0]

        set_mtoon_tex(
            mat,
            save_arr_as_bl_img(hi, "morgan_hi_face_skin"),
            shade_rgb=(0.91, 0.85, 0.86),
            outline_px=0.00075,
            outline_rgb=(0.34, 0.28, 0.30),
        )

    elif "EyeIris" in mn:
        h_e, w_e, _ = hi.shape
        non_bg = (hi[..., 0] > 55) | (hi[..., 1] > 55) | (hi[..., 2] > 55)
        yy, xx = np.mgrid[0:h_e, 0:w_e].astype(np.float32)
        out_iris = np.zeros_like(hi)
        out_iris[..., 3] = hi[..., 3]
        for x_lo, x_hi in [(0, w_e // 2), (w_e // 2, w_e)]:
            sub = non_bg[:, x_lo:x_hi]
            if not np.any(sub):
                continue
            ys, xs = np.where(sub)
            cx = xs.mean() + x_lo
            cy = ys.mean()
            rx = max(8.0, (xs.max() - xs.min()) * 0.45)
            ry = max(10.0, (ys.max() - ys.min()) * 0.47)
            dx = (xx - cx) / rx
            dy = (yy - cy) / ry
            r2 = dx * dx + dy * dy
            in_eye = r2 <= 1.0
            r = np.sqrt(np.maximum(0.0, r2))

            v_grad = np.clip((dy + 0.85) / 1.70, 0.0, 1.0)
            ir_r = 16.0 + v_grad * 104.0
            ir_g = 56.0 + v_grad * 172.0
            ir_b = 128.0 + v_grad * 127.0

            ring = np.clip((r - 0.78) / 0.22, 0.0, 1.0)
            ir_r = ir_r * (1.0 - 0.78 * ring) + 12.0 * ring
            ir_g = ir_g * (1.0 - 0.75 * ring) + 28.0 * ring
            ir_b = ir_b * (1.0 - 0.55 * ring) + 72.0 * ring

            rp = np.sqrt((dx / 0.27) ** 2 + (dy / 0.35) ** 2)
            pupil = np.clip(1.0 - (rp - 0.76) / 0.24, 0.0, 1.0)
            ir_r = ir_r * (1.0 - 0.90 * pupil) + 10.0 * pupil
            ir_g = ir_g * (1.0 - 0.86 * pupil) + 20.0 * pupil
            ir_b = ir_b * (1.0 - 0.72 * pupil) + 48.0 * pupil

            hl = np.exp(-(((dx + 0.30) / 0.15) ** 2 + ((dy + 0.32) / 0.15) ** 2))
            ir_r = np.clip(ir_r + hl * 245.0, 0, 255)
            ir_g = np.clip(ir_g + hl * 248.0, 0, 255)
            ir_b = np.clip(ir_b + hl * 255.0, 0, 255)

            sub_col = (xx >= x_lo) & (xx < x_hi)
            mask_e = sub_col & in_eye
            out_iris[mask_e, 0] = ir_r[mask_e]
            out_iris[mask_e, 1] = ir_g[mask_e]
            out_iris[mask_e, 2] = ir_b[mask_e]
            out_iris[sub_col & (~in_eye), 3] = 0.0
        set_mtoon_tex(mat, save_arr_as_bl_img(out_iris, "morgan_hi_iris"), cutout=True, outline_px=0.0)

    elif "FaceBrow" in mn:
        hi[..., 0] = 118.0
        hi[..., 1] = 126.0
        hi[..., 2] = 142.0
        set_mtoon_tex(mat, save_arr_as_bl_img(hi, "morgan_hi_brow"), outline_px=0.0)

    elif "FaceEyeline" in mn:
        hi[..., 0] = 22.0
        hi[..., 1] = 26.0
        hi[..., 2] = 38.0
        set_mtoon_tex(mat, save_arr_as_bl_img(hi, "morgan_hi_eyeline"), outline_px=0.0)

    else:
        # Strip any residual matcap/emissive on FaceMouth / EyeWhite / EyeHighlight too
        set_mtoon_tex(mat, src, outline_px=0.0)

print("=== [3/5] Painting 1:1 FGO Morgan Stage-2 Bodysuit, Bare Midriff, Stockings & High-Slit Royal Skirt ===")
tie_slots = {
    idx for idx, ms in enumerate(body.material_slots)
    if ms.material and "Accessory_Tie" in ms.material.name
}
bm_b = bmesh.new()
bm_b.from_mesh(body.data)
bmesh.ops.delete(bm_b, geom=[f for f in bm_b.faces if f.material_index in tie_slots], context="FACES")
bm_b.to_mesh(body.data)
bm_b.free()

silver_img = bpy.data.images.load(silver_strand_path)
silver_img.pack()

for slot_idx, ms in enumerate(body.material_slots):
    mat = ms.material
    if not mat:
        continue
    mn = mat.name
    if "HairBack_00_HAIR" in mn:
        set_mtoon_tex(mat, silver_img, shade_rgb=(0.80, 0.84, 0.91), outline_px=0.00085, outline_rgb=(0.34, 0.38, 0.46))

    elif "Body_00_SKIN" in mn:
        res = 1024
        xyz, valid = rasterize_uv_to_world_xyz(body, slot_idx, res=res)
        X, Y, Z = xyz[..., 0], xyz[..., 1], xyz[..., 2]
        ax = np.abs(X)

        tex = np.zeros((res, res, 4), dtype=np.float32)
        tex[..., 0] = 253.0
        tex[..., 1] = 241.0
        tex[..., 2] = 237.0
        tex[..., 3] = 255.0

        navel = valid & (Y < -0.04) & ((ax / 0.0055) ** 2 + ((Z - 1.076) / 0.011) ** 2 < 1.0)
        tex[navel, :3] = [196.0, 170.0, 172.0]

        choker = valid & (Z >= 1.384) & (Z <= 1.404) & (ax < 0.065)
        tex[choker, :3] = [18.0, 146.0, 232.0]
        choker_edge = valid & ((np.abs(Z - 1.384) < 0.0025) | (np.abs(Z - 1.404) < 0.0025)) & (ax < 0.065)
        tex[choker_edge, :3] = [14.0, 96.0, 168.0]

        z_sweetheart = 1.276 - 0.052 * np.exp(-((ax / 0.034) ** 2)) - 0.22 * np.maximum(0.0, ax - 0.072)
        z_top_bustier = np.where(Y < 0.01, z_sweetheart, 1.235)

        t_mid = np.clip((Z - 0.995) / (1.192 - 0.995), 0.0, 1.0)
        cutout_half_w = np.where(
            t_mid < 0.46,
            (t_mid / 0.46) * 0.056,
            0.056 - ((t_mid - 0.46) / 0.54) * 0.035,
        )
        in_midriff_cutout = (Y < 0.0) & (Z > 0.995) & (Z < 1.192) & (ax < cutout_half_w)
        in_hip_slit = (Z > 0.765) & (Z < 0.965) & (ax > 0.064)

        in_bodysuit = (
            valid & (ax < 0.150) & (Z <= z_top_bustier) & (Z >= 0.84)
            & (~in_midriff_cutout) & (~in_hip_slit)
        )
        tex[in_bodysuit, :3] = [20.0, 24.0, 35.0]

        cyan_neck_trim = valid & (ax < 0.135) & (Y < 0.01) & (Z <= z_top_bustier) & (Z >= z_top_bustier - 0.012)
        under_bust_band = valid & (Y < 0.01) & (ax < 0.125) & (Z >= 1.188) & (Z <= 1.202)
        v_border = (
            valid & (Y < 0.0) & (Z >= 0.975) & (Z <= 1.105)
            & (ax >= cutout_half_w) & (ax <= cutout_half_w + 0.014)
        )
        hip_arch_cyan = (
            valid & (Y < 0.01) & (Z >= 0.955) & (Z <= 0.985) & (ax >= 0.064) & (ax <= 0.115)
        )
        tex[cyan_neck_trim | under_bust_band | v_border | hip_arch_cyan, :3] = [22.0, 158.0, 240.0]

        arm_wrap = valid & (ax >= 0.155) & (ax <= 0.245) & (Z > 1.25)
        tex[arm_wrap, :3] = [18.0, 150.0, 236.0]

        stockings = valid & (Z <= 0.765) & (ax < 0.22)
        tex[stockings, :3] = [25.0, 28.0, 38.0]
        stocking_top = valid & (Z > 0.752) & (Z <= 0.768) & (ax < 0.22)
        tex[stocking_top, :3] = [15.0, 17.0, 24.0]

        set_mtoon_tex(
            mat,
            save_arr_as_bl_img(tex, "morgan_1to1_body_skin"),
            shade_rgb=(0.90, 0.85, 0.86),
            outline_px=0.00075,
            outline_rgb=(0.30, 0.27, 0.32),
        )

    elif "Bottoms_01_CLOTH" in mn:
        res = 1024
        xyz, valid = rasterize_uv_to_world_xyz(body, slot_idx, res=res)
        X, Y, Z = xyz[..., 0], xyz[..., 1], xyz[..., 2]
        ax = np.abs(X)

        tex = np.zeros((res, res, 4), dtype=np.float32)
        tex[..., :3] = [245.0, 248.0, 253.0]
        tex[..., 3] = 255.0

        front_waist_clear = valid & (Y < 0.02) & (Z > 0.985)
        tex[front_waist_clear, 3] = 0.0

        thigh_slit_hole = valid & (Y < 0.015) & (ax > 0.068) & (ax < 0.122)
        tex[thigh_slit_hole, 3] = 0.0

        center_slit = valid & (Y < 0.0) & (Z < 0.79) & (ax < 0.012 + (0.79 - Z) * 0.16)
        tex[center_slit, 3] = 0.0

        front_tabard = valid & (Y < 0.015) & (ax <= 0.068) & (tex[..., 3] > 128)
        tex[front_tabard, :3] = [18.0, 22.0, 34.0]

        v_chevron = front_tabard & (np.abs((Z - 0.915) - ax * 1.15) < 0.014)
        inner_stripes = front_tabard & (ax > 0.044) & (ax < 0.055) & (Z < 0.95)
        diamond_emblem = front_tabard & ((ax / 0.012 + np.abs(Z - 0.855) / 0.026) <= 1.0)
        tex[v_chevron | inner_stripes | diamond_emblem, :3] = [24.0, 168.0, 246.0]

        set_mtoon_tex(
            mat,
            save_arr_as_bl_img(tex, "morgan_1to1_skirt"),
            shade_rgb=(0.83, 0.86, 0.93),
            cutout=True,
            double_sided=True,
            outline_px=0.0008,
        )

    elif "Shoes_01_CLOTH" in mn:
        res = 512
        xyz, valid = rasterize_uv_to_world_xyz(body, slot_idx, res=res)
        X, Y = xyz[..., 0], xyz[..., 1]
        tex = np.full((res, res, 4), 255.0, dtype=np.float32)
        tex[..., :3] = [18.0, 22.0, 34.0]
        stripe = valid & (Y < -0.01) & (np.abs(np.abs(X) - 0.075) < 0.009)
        tex[stripe, :3] = [26.0, 172.0, 246.0]
        set_mtoon_tex(mat, save_arr_as_bl_img(tex, "morgan_1to1_boots"))

print("=== [4/5] Sculpting 1:1 Stage-2 Morgan Hair, Drooping Satin Ponytail Bow, Draped Hooded Mantle, Anti-Aliased Split Bell Sleeves & Vivid Azure-Gold Filigree Ribbons ===")
clip_slots = {
    idx for idx, ms in enumerate(hair.material_slots)
    if ms.material and ("HAIR_02" in ms.material.name or "HAIR_03" in ms.material.name)
}
bm_h = bmesh.new()
bm_h.from_mesh(hair.data)
h_mat_w = hair.matrix_world
h_inv = h_mat_w.inverted()

faces_to_del = []
for f in bm_h.faces:
    if f.material_index in clip_slots:
        faces_to_del.append(f)
        continue
    wc = h_mat_w @ f.calc_center_median()
    if wc.z < 1.465 or (wc.y < -0.046 and wc.z < 1.600):
        faces_to_del.append(f)
bmesh.ops.delete(bm_h, geom=faces_to_del, context="FACES")

# Narrow remaining upper skull hair cap by HEAD_X_SCALE to match slender Takeuchi face!
for v in bm_h.verts:
    w_co = h_mat_w @ v.co
    w_co.x *= HEAD_X_SCALE
    v.co = h_inv @ w_co

uv_h = bm_h.loops.layers.uv.verify()


def add_hair_strip(bm_target, uv_layer_t, world_inv, pts_center, widths, curve_depth=0.008):
    segs_u = 4
    rows = []
    n_p = len(pts_center)
    for iv, (pt, w) in enumerate(zip(pts_center, widths)):
        tv = iv / max(1, n_p - 1)
        p_prev = Vector(pts_center[max(0, iv - 1)])
        p_next = Vector(pts_center[min(n_p - 1, iv + 1)])
        tang = (p_next - p_prev).normalized()
        outward = Vector((pt[0] * 0.42, pt[1] - 0.015, 0.0))
        if outward.length < 1e-4:
            outward = Vector((0.0, -1.0, 0.0))
        outward.normalize()
        lat = tang.cross(outward).normalized()
        row = []
        for iu in range(segs_u + 1):
            tu = iu / segs_u - 0.5
            arch = (1.0 - 4.0 * tu * tu) * curve_depth
            w_pt = Vector(pt) + lat * (tu * w) + outward * arch
            v = bm_target.verts.new(world_inv @ w_pt)
            row.append((v, iu / segs_u, tv))
        rows.append(row)
    for iv in range(n_p - 1):
        for iu in range(segs_u):
            v00, u00, t00 = rows[iv][iu]
            v10, u10, t10 = rows[iv][iu + 1]
            v11, u11, t11 = rows[iv + 1][iu + 1]
            v01, u01, t01 = rows[iv + 1][iu]
            f = bm_target.faces.new((v00, v10, v11, v01))
            f.material_index = 0
            f.smooth = True
            for lp, uv_p in zip(f.loops, [(u00, 1 - t00), (u10, 1 - t10), (u11, 1 - t11), (u01, 1 - t01)]):
                lp[uv_layer_t].uv = uv_p


# 1a) Seamless Forehead Bang Curtain (narrowed to HEAD_X_SCALE)
add_hair_strip(
    bm_h, uv_h, h_inv,
    [
        (0.0, -0.014, 1.642),
        (0.0, -0.062, 1.612),
        (0.0, -0.084, 1.576),
        (0.0, -0.087, 1.546),
        (0.0, -0.085, 1.524),
    ],
    [0.096, 0.120, 0.126, 0.122, 0.114],
    curve_depth=0.008,
)

# 1b) Takeuchi Morgan Layered Blunt-Tapered Bang Locks across eyebrow line (z=1.511..1.519)
for bx, bw, bz_tip in [
    (-0.058, 0.025, 1.512),
    (-0.042, 0.024, 1.518),
    (-0.026, 0.023, 1.516),
    (-0.010, 0.022, 1.510),
    (0.006,  0.022, 1.511),
    (0.022,  0.023, 1.517),
    (0.040,  0.024, 1.518),
    (0.058,  0.025, 1.512),
]:
    pts = [
        (bx * 0.52, -0.014, 1.643),
        (bx * 0.78, -0.062, 1.614),
        (bx * 0.95, -0.087, 1.578),
        (bx * 1.00, -0.091, 1.545),
        (bx * 1.00, -0.087, bz_tip),
    ]
    wds = [bw * 0.80, bw * 1.12, bw * 1.18, bw * 0.96, bw * 0.28]
    add_hair_strip(bm_h, uv_h, h_inv, pts, wds, curve_depth=0.006)

# 2) Morgan's Iconic Long Straight Cheek-Framing Hime Side Locks (hugging slender cheeks closely!) + Braided Ear-Tuck
for side in (-1, 1):
    pts_side = [
        (side * 0.066, -0.028, 1.612),
        (side * 0.075, -0.064, 1.556),
        (side * 0.074, -0.072, 1.490),
        (side * 0.068, -0.075, 1.425),
        (side * 0.064, -0.078, 1.358),
        (side * 0.062, -0.082, 1.295),
    ]
    wds_side = [0.026, 0.030, 0.028, 0.023, 0.016, 0.005]
    add_hair_strip(bm_h, uv_h, h_inv, pts_side, wds_side, curve_depth=0.0065)

    pts_wisp = [
        (side * 0.060, -0.052, 1.578),
        (side * 0.066, -0.076, 1.515),
        (side * 0.058, -0.077, 1.456),
        (side * 0.048, -0.074, 1.414),
    ]
    wds_wisp = [0.016, 0.018, 0.013, 0.004]
    add_hair_strip(bm_h, uv_h, h_inv, pts_wisp, wds_wisp, curve_depth=0.0045)

    pts_braid = [
        (side * 0.074, -0.038, 1.564),
        (side * 0.088, +0.005, 1.560),
        (side * 0.080, +0.052, 1.556),
        (side * 0.048, +0.092, 1.552),
    ]
    wds_braid = [0.021, 0.025, 0.025, 0.019]
    add_hair_strip(bm_h, uv_h, h_inv, pts_braid, wds_braid, curve_depth=0.010)

# 3) Voluminous Flowing Silver High Ponytail fanning behind shoulders/waist
for px_ang, pw, pz_len in [
    (0.0,   0.095, 0.78),
    (-0.44, 0.068, 0.76),
    (0.44,  0.068, 0.76),
    (-0.82, 0.052, 0.70),
    (0.82,  0.052, 0.70),
]:
    pts_p = []
    wds_p = []
    for k in range(14):
        tk = k / 13.0
        px = math.sin(px_ang) * (0.026 + (tk ** 0.90) * 0.25)
        py = 0.105 + math.sin(tk * math.pi * 0.68) * 0.085 + tk * 0.04
        pz = 1.555 + math.sin(tk * math.pi) * 0.024 - (tk ** 1.08) * pz_len
        pts_p.append((px, py, pz))
        tp = (0.45 + tk * 4.5) if tk < 0.10 else (1.0 - tk * 0.86)
        wds_p.append(pw * max(0.06, tp))
    add_hair_strip(bm_h, uv_h, h_inv, pts_p, wds_p, curve_depth=0.012)

bmesh.ops.recalc_face_normals(bm_h, faces=bm_h.faces)
bm_h.to_mesh(hair.data)
bm_h.free()

vg_h_head = hair.vertex_groups.get("J_Bip_C_Head") or hair.vertex_groups.new(name="J_Bip_C_Head")
for idx, v in enumerate(hair.data.vertices):
    if len(v.groups) == 0:
        vg_h_head.add([idx], 1.0, "REPLACE")

for ms in hair.material_slots:
    if ms.material:
        set_mtoon_tex(
            ms.material,
            silver_img,
            shade_rgb=(0.80, 0.84, 0.91),
            double_sided=True,
            outline_px=0.00085,
            outline_rgb=(0.34, 0.38, 0.46),
        )


# --- Genuine Double-Sided VRM/MToon Custom Garment Materials ---
def make_mtoon_solid_mat(name, rgb255, shade_rgb=(0.82, 0.86, 0.93), outline_px=0.0008, outline_rgb=(0.30, 0.34, 0.42)):
    arr = np.zeros((32, 32, 4), dtype=np.float32)
    arr[..., 0], arr[..., 1], arr[..., 2], arr[..., 3] = rgb255[0], rgb255[1], rgb255[2], 255.0
    bl_i = save_arr_as_bl_img(arr, f"solid_{name}")
    base_m = hair.material_slots[0].material.copy()
    base_m.name = name
    set_mtoon_tex(base_m, bl_i, shade_rgb=shade_rgb, double_sided=True, outline_px=outline_px, outline_rgb=outline_rgb)
    return base_m


def make_bell_sleeve_mat():
    """512x512 razor-sharp UV texture for Morgan's split snow-white bell sleeves with diagonal obsidian-black V-gusset (zero polygon stair-steps!)."""
    res = 512
    arr = np.zeros((res, res, 4), dtype=np.float32)
    # Crisp snow-white royal sleeve cloth (#f7f9fe)
    arr[..., 0], arr[..., 1], arr[..., 2], arr[..., 3] = 247.0, 249.0, 254.0, 255.0
    yy, xx = np.mgrid[0:res, 0:res].astype(np.float32)
    u = xx / (res - 1.0)         # 0..1 around sleeve circumference (ang = u * 2*pi)
    tv = 1.0 - yy / (res - 1.0)  # 0 at bicep -> 1 at flared wrist cuff
    ang = u * 2.0 * math.pi

    # Subtle vertical pleat crease lines on white bell sleeve (exact Takeuchi body.png pleat detail!)
    pleat = (np.abs(np.sin(ang * 3.0)) < 0.045) & (tv > 0.25)
    arr[pleat, :3] = [226.0, 232.0, 242.0]
    cuff_hem = tv > 0.975
    arr[cuff_hem, :3] = [216.0, 224.0, 236.0]

    # Smooth vector-sharp diagonal obsidian-black triangular V-gusset on front-lower split (centered at ang = pi + 0.42)!
    d_ang = np.abs(((ang - (math.pi + 0.42) + math.pi) % (2.0 * math.pi)) - math.pi)
    half_span = np.maximum(0.0, (tv - 0.26) / 0.74) * 0.96
    in_gusset = (tv > 0.26) & (d_ang < half_span)
    arr[in_gusset, :3] = [20.0, 23.0, 34.0]
    # Crisp slate seam trim right along the white/black diagonal split edge
    seam = (tv > 0.25) & (np.abs(d_ang - half_span) < 0.022)
    arr[seam, :3] = [165.0, 176.0, 194.0]

    bl_i = save_arr_as_bl_img(arr, "morgan_bell_sleeve_tex")
    base_m = hair.material_slots[0].material.copy()
    base_m.name = "Morgan_Bell_Sleeve"
    set_mtoon_tex(
        base_m,
        bl_i,
        shade_rgb=(0.82, 0.86, 0.93),
        double_sided=True,
        outline_px=0.0008,
        outline_rgb=(0.30, 0.34, 0.42),
    )
    return base_m


def make_azure_gold_filigree_ribbon_mat():
    h_r, w_r = 512, 128
    arr = np.zeros((h_r, w_r, 4), dtype=np.float32)
    # Deep vivid FGO Morgan Stage-2 royal azure-blue (#1094e8)
    arr[..., 0], arr[..., 1], arr[..., 2], arr[..., 3] = 16.0, 148.0, 232.0, 255.0
    yy, xx = np.mgrid[0:h_r, 0:w_r].astype(np.float32)
    u = xx / (w_r - 1.0)
    v = yy / (h_r - 1.0)

    lower = v > 0.34
    border = lower & ((np.abs(u - 0.12) < 0.030) | (np.abs(u - 0.88) < 0.030))
    v_rep = ((v - 0.38) * 5.0) % 1.0
    d1 = np.abs(np.abs(u - 0.50) * 1.85 + np.abs(v_rep - 0.50) - 0.52) < 0.052
    d2 = np.abs(np.abs(u - 0.50) * 1.85 + np.abs(((v_rep + 0.5) % 1.0) - 0.50) - 0.35) < 0.044
    center_spine = (v > 0.36) & (np.abs(u - 0.50) < 0.024)
    gold_hem = v > 0.960
    gold_mask = border | (lower & (d1 | d2 | center_spine)) | gold_hem
    arr[gold_mask, :3] = [236.0, 174.0, 52.0]

    bl_i = save_arr_as_bl_img(arr, "morgan_azure_filigree_ribbon")
    base_m = hair.material_slots[0].material.copy()
    base_m.name = "Morgan_Azure_Filigree_Ribbon"
    set_mtoon_tex(
        base_m,
        bl_i,
        shade_rgb=(0.78, 0.86, 0.96),
        double_sided=True,
        outline_px=0.00075,
        outline_rgb=(0.14, 0.28, 0.46),
    )
    return base_m


mat_white_cloth = make_mtoon_solid_mat("Morgan_Snow_Mantle", (247, 249, 254), shade_rgb=(0.82, 0.86, 0.93))
mat_bell_sleeve = make_bell_sleeve_mat()
mat_obsidian = make_mtoon_solid_mat("Morgan_Obsidian", (20, 23, 34), shade_rgb=(0.64, 0.68, 0.78), outline_px=0.0005)
mat_azure_ribbon = make_azure_gold_filigree_ribbon_mat()
mat_gold_knot = make_mtoon_solid_mat("Morgan_Royal_Gold", (236, 168, 44), shade_rgb=(0.82, 0.70, 0.46), outline_rgb=(0.42, 0.28, 0.12))
mat_chest_bow = make_mtoon_solid_mat("Morgan_Chest_Blue_Bow", (18, 150, 236), shade_rgb=(0.76, 0.86, 0.96), outline_rgb=(0.14, 0.28, 0.46))


def append_prim(bm_dst, mesh_src, mat_i, xf):
    b2 = bmesh.new()
    b2.from_mesh(mesh_src)
    bmesh.ops.transform(b2, matrix=xf, verts=b2.verts)
    for f in b2.faces:
        f.material_index = mat_i
        f.smooth = True
    t = bpy.data.meshes.new("_t")
    b2.to_mesh(t)
    b2.free()
    bm_dst.from_mesh(t)
    bpy.data.meshes.remove(t)


# --- C. Stage-2 Soft Drooping Black Satin Ponytail Ribbon Bow (`Morgan_Crown` prevents app.js from adding a crown!) ---
# Droops softly downward behind the ponytail knot (NOT sticking up like cat ears!)
bm_c = bmesh.new()
bow_c = Matrix.Translation((0.012, 0.078, 1.548)) @ Euler((-0.10, 0.0, 0.0)).to_matrix().to_4x4()
bpy.ops.mesh.primitive_uv_sphere_add(segments=14, ring_count=10, radius=0.022)
ko_c = bpy.context.active_object
append_prim(bm_c, ko_c.data, 0, bow_c @ Matrix.Scale(0.7, 4, (0, 1, 0)))
bpy.data.objects.remove(ko_c, do_unlink=True)

for side in (-1, 1):
    # Rounded satin bow loops angled gently DOWNWARD (-24 deg) behind head so they read as a plush ribbon bow, never cat ears!
    bpy.ops.mesh.primitive_uv_sphere_add(segments=16, ring_count=10, radius=0.046)
    wo = bpy.context.active_object
    append_prim(
        bm_c, wo.data, 0,
        bow_c @ Matrix.Translation((side * 0.056, -0.006, -0.006))
        @ Euler((0.0, side * 0.24, side * 0.36)).to_matrix().to_4x4()
        @ Matrix.Diagonal((1.15, 0.34, 0.62, 1.0))
    )
    bpy.data.objects.remove(wo, do_unlink=True)

    # Flowing downward black satin bow tails peeking softly behind ears/neck
    bpy.ops.mesh.primitive_cone_add(vertices=8, radius1=0.028, radius2=0.008, depth=0.14)
    to = bpy.context.active_object
    append_prim(
        bm_c, to.data, 0,
        bow_c @ Matrix.Translation((side * 0.064, -0.010, -0.068))
        @ Euler((math.pi + 0.06, side * 0.28, 0.0)).to_matrix().to_4x4()
        @ Matrix.Scale(0.28, 4, (0, 1, 0))
    )
    bpy.data.objects.remove(to, do_unlink=True)

bmesh.ops.recalc_face_normals(bm_c, faces=bm_c.faces)
cmesh = bpy.data.meshes.new("Morgan_Crown_Mesh")
bm_c.to_mesh(cmesh)
bm_c.free()
if not cmesh.uv_layers:
    cmesh.uv_layers.new(name="UVMap")
cobj = bpy.data.objects.new("Morgan_Crown", cmesh)
bpy.context.scene.collection.objects.link(cobj)
cobj.data.materials.append(mat_obsidian)
cobj.parent = arm
cmod = cobj.modifiers.new(name="Armature", type="ARMATURE")
cmod.object = arm
cobj.vertex_groups.new(name="J_Bip_C_Head").add(list(range(len(cmesh.vertices))), 1.0, "REPLACE")

# --- D. Sculpt 1:1 Stage-2 Draped White Hooded Mantle + Anti-Aliased Split Bell Sleeves + Gold Bow-Knots + Vivid Azure-Gold Ribbons ---
bm_g = bmesh.new()
uv_g = bm_g.loops.layers.uv.get("UVMap") or bm_g.loops.layers.uv.new("UVMap")
# Slots: 0=mat_white_cloth, 1=mat_bell_sleeve, 2=mat_azure_ribbon, 3=mat_gold_knot, 4=mat_chest_bow

# 1) Cozy Draped Open White Hooded Shoulder Mantle (front-facing normals + double-sided + crisp cel outline!)
n_u, n_v = 36, 12
cape_grid = []
for iv in range(n_v + 1):
    tv = iv / n_v
    row = []
    for iu in range(n_u + 1):
        tu = iu / n_u
        theta = (-0.24 + tu * 1.48) * math.pi
        back_f = max(0.0, math.sin(theta))
        side_f = abs(math.cos(theta))
        hood_puff = math.sin(min(1.0, tv * 1.6) * math.pi) * (0.024 + side_f * 0.022)
        rx = 0.084 + tv * (0.150 + back_f * 0.05) + hood_puff
        ry = 0.072 + tv * (0.048 + back_f * 0.085) + hood_puff * 0.65
        px = math.cos(theta) * rx
        py = math.sin(theta) * ry + 0.018
        pz_top = 1.378 + back_f * 0.036 + side_f * 0.014
        pz_bot = 1.285 - side_f * 0.092 - (back_f ** 1.6) * 0.68
        pz = pz_top * (1.0 - tv) + pz_bot * tv + math.sin(tv * math.pi) * 0.018
        row.append((bm_g.verts.new((px, py, pz)), tu, tv))
    cape_grid.append(row)

for iv in range(n_v):
    for iu in range(n_u):
        v00, u00, t00 = cape_grid[iv][iu]
        v10, u10, t10 = cape_grid[iv][iu + 1]
        v11, u11, t11 = cape_grid[iv + 1][iu + 1]
        v01, u01, t01 = cape_grid[iv + 1][iu]
        # Outward-facing normal winding!
        f = bm_g.faces.new((v00, v01, v11, v10))
        f.material_index = 0
        f.smooth = True
        for lp, uvp in zip(f.loops, [(u00, t00), (u01, t01), (u11, t11), (u10, t10)]):
            lp[uv_g].uv = uvp

# 2) Smooth UV-Textured Split Snow-White & Obsidian-Black Bell Sleeves (zero jagged polygon steps!)
for side in (-1, 1):
    s_u, s_v = 28, 10
    slv_grid = []
    for iv in range(s_v + 1):
        tv = iv / s_v
        px = side * (0.205 + tv * 0.318)
        rad_y = 0.042 + (tv ** 1.42) * 0.078
        rad_z = 0.042 + (tv ** 1.42) * 0.086
        cy = 0.025
        cz = 1.332
        row = []
        for iu in range(s_u + 1):
            u_frac = iu / s_u
            ang = u_frac * 2.0 * math.pi
            vy = cy + math.cos(ang) * rad_y
            vz = cz + math.sin(ang) * rad_z
            row.append((bm_g.verts.new((px, vy, vz)), u_frac, tv))
        slv_grid.append(row)
    for iv in range(s_v):
        for iu in range(s_u):
            v00, u00, t00 = slv_grid[iv][iu]
            v10, u10, t10 = slv_grid[iv][iu + 1]
            v11, u11, t11 = slv_grid[iv + 1][iu + 1]
            v01, u01, t01 = slv_grid[iv + 1][iu]
            # Outward cylinder normals for both side=+1 and side=-1!
            if side > 0:
                verts_f = (v00, v10, v11, v01)
                uvs_f = [(u00, t00), (u10, t10), (u11, t11), (u01, t01)]
            else:
                verts_f = (v00, v01, v11, v10)
                uvs_f = [(u00, t00), (u01, t01), (u11, t11), (u10, t10)]
            f = bm_g.faces.new(verts_f)
            f.material_index = 1
            f.smooth = True
            for lp, uvp in zip(f.loops, uvs_f):
                lp[uv_g].uv = uvp

# 3) 3D Sculpted Azure-Blue Center Chest Bow
chest_bow_xf = Matrix.Translation((0.0, -0.120, 1.202))
bpy.ops.mesh.primitive_uv_sphere_add(segments=10, ring_count=8, radius=0.009)
cbk = bpy.context.active_object
append_prim(bm_g, cbk.data, 4, chest_bow_xf)
bpy.data.objects.remove(cbk, do_unlink=True)

for side in (-1, 1):
    bpy.ops.mesh.primitive_cone_add(vertices=6, radius1=0.016, radius2=0.004, depth=0.034)
    cbo = bpy.context.active_object
    append_prim(
        bm_g, cbo.data, 4,
        chest_bow_xf @ Matrix.Translation((side * 0.016, 0.0, 0.002))
        @ Euler((0.0, -side * (math.pi / 2 - 0.18), -side * 0.22)).to_matrix().to_4x4()
        @ Matrix.Scale(0.38, 4, (0, 1, 0))
    )
    bpy.data.objects.remove(cbo, do_unlink=True)

    bpy.ops.mesh.primitive_cone_add(vertices=6, radius1=0.009, radius2=0.003, depth=0.028)
    cbt = bpy.context.active_object
    append_prim(
        bm_g, cbt.data, 4,
        chest_bow_xf @ Matrix.Translation((side * 0.012, -0.002, -0.016))
        @ Euler((math.pi - 0.12, side * 0.38, math.pi / 4)).to_matrix().to_4x4()
        @ Matrix.Scale(0.32, 4, (0, 1, 0))
    )
    bpy.data.objects.remove(cbt, do_unlink=True)

# 4) Twin Butterfly Golden Collarbone Bow-Knots + Twin Gold Tabs + Front-Facing Vivid Azure-Blue & Gold-Filigree Ribbons!
for side in (-1, 1):
    kx, ky, kz = side * 0.080, -0.084, 1.310
    bpy.ops.mesh.primitive_uv_sphere_add(segments=12, ring_count=8, radius=0.0105)
    g_center = bpy.context.active_object
    append_prim(bm_g, g_center.data, 3, Matrix.Translation((kx, ky - 0.006, kz)) @ Matrix.Scale(0.65, 4, (0, 1, 0)))
    bpy.data.objects.remove(g_center, do_unlink=True)

    for loop_s in (-1, 1):
        # Upper pinched butterfly bow wing angled gracefully like Stage-2 body.png
        bpy.ops.mesh.primitive_uv_sphere_add(segments=12, ring_count=8, radius=0.016)
        ko = bpy.context.active_object
        append_prim(
            bm_g, ko.data, 3,
            Matrix.Translation((kx + loop_s * 0.017, ky - 0.004, kz + 0.004))
            @ Euler((0.0, 0.0, -loop_s * 0.34)).to_matrix().to_4x4()
            @ Matrix.Diagonal((1.15, 0.35, 0.62, 1.0))
        )
        bpy.data.objects.remove(ko, do_unlink=True)

        # Crisp tapered golden ribbon tail hanging over top of azure stole ribbon
        bpy.ops.mesh.primitive_cone_add(vertices=4, radius1=0.0095, radius2=0.004, depth=0.040)
        go_tab = bpy.context.active_object
        append_prim(
            bm_g, go_tab.data, 3,
            Matrix.Translation((kx + loop_s * 0.010, ky - 0.010, kz - 0.022))
            @ Euler((math.pi - 0.10, loop_s * 0.24, math.pi / 4)).to_matrix().to_4x4()
            @ Matrix.Scale(0.36, 4, (0, 1, 0))
        )
        bpy.data.objects.remove(go_tab, do_unlink=True)

    r_rows = []
    n_rv = 16
    for iv in range(n_rv + 1):
        tv = iv / n_rv
        rz = 1.300 - tv * 0.66
        chest_clear = math.exp(-(((rz - 1.215) / 0.075) ** 2)) * 0.045
        ry = -0.080 - chest_clear - tv * 0.022
        rx_c = side * (0.082 + tv * 0.018)
        rw = 0.019 + tv * 0.011
        r_rows.append([
            (bm_g.verts.new((rx_c - rw, ry, rz)), 0.0, tv),
            (bm_g.verts.new((rx_c, ry - 0.003, rz)), 0.5, tv),
            (bm_g.verts.new((rx_c + rw, ry, rz)), 1.0, tv),
        ])
    for iv in range(n_rv):
        for iu in range(2):
            v00, u00, t00 = r_rows[iv][iu]
            v10, u10, t10 = r_rows[iv][iu + 1]
            v11, u11, t11 = r_rows[iv + 1][iu + 1]
            v01, u01, t01 = r_rows[iv + 1][iu]
            # CRITICAL: Counter-clockwise winding viewed from -Y (front) -> normal points strictly toward -Y (camera)!
            f = bm_g.faces.new((v00, v01, v11, v10))
            f.material_index = 2
            f.smooth = True
            for lp, uvp in zip(f.loops, [(u00, 1.0 - t00), (u01, 1.0 - t01), (u11, 1.0 - t11), (u10, 1.0 - t10)]):
                lp[uv_g].uv = uvp

gmesh = bpy.data.meshes.new("Morgan_Stage2_Garments_Mesh")
bm_g.to_mesh(gmesh)
bm_g.free()

gobj = bpy.data.objects.new("Morgan_Stage2_Garments", gmesh)
bpy.context.scene.collection.objects.link(gobj)
for m in (mat_white_cloth, mat_bell_sleeve, mat_azure_ribbon, mat_gold_knot, mat_chest_bow):
    gobj.data.materials.append(m)

gobj.parent = arm
gmod = gobj.modifiers.new(name="Armature", type="ARMATURE")
gmod.object = arm

vgs = {
    bname: gobj.vertex_groups.new(name=bname)
    for bname in [
        "J_Bip_C_Hips", "J_Bip_C_Spine", "J_Bip_C_Chest", "J_Bip_C_UpperChest",
        "J_Bip_L_Shoulder", "J_Bip_L_UpperArm", "J_Bip_L_LowerArm",
        "J_Bip_R_Shoulder", "J_Bip_R_UpperArm", "J_Bip_R_LowerArm",
    ]
}

for idx, v in enumerate(gmesh.vertices):
    x, y, z = v.co.x, v.co.y, v.co.z
    ax = abs(x)
    if ax >= 0.202 and z > 1.20 and abs(y - 0.025) < 0.145:
        prefix = "J_Bip_L_" if x > 0 else "J_Bip_R_"
        t_fore = max(0.0, min(1.0, (ax - 0.27) / 0.10))
        if t_fore < 1.0:
            vgs[prefix + "UpperArm"].add([idx], 1.0 - t_fore, "REPLACE")
        if t_fore > 0.0:
            vgs[prefix + "LowerArm"].add([idx], t_fore, "REPLACE")
    elif z > 1.185 and ax > 0.105:
        prefix = "J_Bip_L_" if x > 0 else "J_Bip_R_"
        t_sh = max(0.0, min(0.68, (ax - 0.105) / 0.130))
        vgs["J_Bip_C_UpperChest"].add([idx], 1.0 - t_sh, "REPLACE")
        vgs[prefix + "Shoulder"].add([idx], t_sh * 0.65, "REPLACE")
        vgs[prefix + "UpperArm"].add([idx], t_sh * 0.35, "REPLACE")
    elif z >= 1.21:
        vgs["J_Bip_C_UpperChest"].add([idx], 1.0, "REPLACE")
    elif z >= 1.09:
        vgs["J_Bip_C_Chest"].add([idx], 1.0, "REPLACE")
    elif z >= 0.97:
        vgs["J_Bip_C_Spine"].add([idx], 1.0, "REPLACE")
    else:
        vgs["J_Bip_C_Hips"].add([idx], 1.0, "REPLACE")

vrm_ext = getattr(arm.data, "vrm_addon_extension", None)
if vrm_ext and hasattr(vrm_ext, "vrm0"):
    vrm_ext.vrm0.meta.title = "Morgan le Fay Stage-2 (1:1 Takeuchi Multi-Part VRM)"
    vrm_ext.vrm0.meta.author = "AetherMate"
    vrm_ext.vrm0.meta.version = "5.2"

print("=== [5/5] Exporting 1:1 FGO Stage-2 Morgan VRM -> assets/morgan_3d.vrm ===")
bpy.ops.export_scene.vrm(filepath=OUT_VRM, armature_object_name=arm.name)
print("Exported 1:1 VRM size:", round(os.path.getsize(OUT_VRM) / 1e6, 2), "MB ->", OUT_VRM)
