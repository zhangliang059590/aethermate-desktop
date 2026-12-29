import bpy
import bmesh
import math
import os
import numpy as np
from mathutils import Vector, Matrix, Euler

SCRATCH_PARTS = "/Users/zhangliang11/.gemini/antigravity/brain/6d1f0fac-e2ea-43f8-8525-aae318ac0ace/scratch/vrm_parts"
WORK_TEX_DIR = "/Users/zhangliang11/.gemini/antigravity/brain/6d1f0fac-e2ea-43f8-8525-aae318ac0ace/scratch/morgan_vrm_tex"
PROJECT_DIR = "/Users/zhangliang11/.gemini/antigravity/scratch/desk-companion"
OUT_VRM = os.path.join(PROJECT_DIR, "assets", "morgan_3d.vrm")

os.makedirs(WORK_TEX_DIR, exist_ok=True)
bpy.ops.preferences.addon_enable(module="bl_ext.user_default.vrm")


def get_img_arr_topdown(bl_img):
    w, h = bl_img.size[0], bl_img.size[1]
    buf = np.empty(w * h * 4, dtype=np.float32)
    bl_img.pixels.foreach_get(buf)
    return buf.reshape((h, w, 4))[::-1].copy() * 255.0


def set_img_arr_topdown(bl_img, arr255, tag):
    h, w, _ = arr255.shape
    cs = bl_img.colorspace_settings.name
    tmp_img = bpy.data.images.new(f"_tmp_{tag}", width=w, height=h, alpha=True)
    norm = np.clip(arr255 / 255.0, 0.0, 1.0).astype(np.float32)[::-1]
    tmp_img.pixels.foreach_set(norm.ravel())
    out_p = os.path.join(WORK_TEX_DIR, f"mod_{tag}.png")
    tmp_img.filepath_raw = out_p
    tmp_img.file_format = "PNG"
    tmp_img.save()
    bpy.data.images.remove(tmp_img)

    new_img = bpy.data.images.load(out_p)
    new_img.colorspace_settings.name = cs
    new_img.pack()
    bl_img.user_remap(new_img)
    return new_img


def recolor_hair_to_morgan_silver(arr):
    rgb = arr[..., :3]
    alpha = arr[..., 3:4]
    lum = (0.299 * rgb[..., 0] + 0.587 * rgb[..., 1] + 0.114 * rgb[..., 2]) / 255.0
    # Bright creamy FGO Morgan platinum-silver (#e4e9f2 .. #fbfdff)
    s = np.clip((lum - 0.18) / 0.72, 0.0, 1.0)
    s = np.power(s, 0.62)
    h = arr.shape[0]
    v_grad = np.linspace(0.0, 1.0, h, dtype=np.float32)[:, None]
    tip_mix = np.clip((v_grad - 0.70) / 0.30, 0.0, 1.0)

    r = (228.0 + s * 25.0) * (1.0 - tip_mix * 0.04)
    g = (233.0 + s * 21.0) * (1.0 + tip_mix * 0.01)
    b = (243.0 + s * 12.0) * (1.0 + tip_mix * 0.02)
    return np.concatenate([np.stack([r, g, b], axis=-1), alpha], axis=-1)


def recolor_iris_to_morgan_cyan(arr):
    rgb = arr[..., :3]
    alpha = arr[..., 3:4]
    lum = 0.299 * rgb[..., 0] + 0.587 * rgb[..., 1] + 0.114 * rgb[..., 2]
    mid = ((lum > 26) & (lum < 232)).astype(np.float32)[..., None]
    new_r = rgb[..., 0:1] * (1.0 - 0.48 * mid)
    new_g = np.clip(rgb[..., 1:2] * (1.0 + 0.16 * mid) + 16.0 * mid, 0, 255)
    new_b = np.clip(rgb[..., 2:3] * (1.0 + 0.32 * mid) + 38.0 * mid, 0, 255)
    return np.concatenate([new_r, new_g, new_b, alpha], axis=-1)


def recolor_inner_dress_obsidian_cyan(arr):
    r, g, b, a = arr[..., 0], arr[..., 1], arr[..., 2], arr[..., 3]
    is_gold = (r > b - 5) & (r > 120) & (a > 10)
    lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255.0

    nr = 14.0 + lum * 22.0
    ng = 18.0 + lum * 27.0
    nb = 30.0 + lum * 42.0

    nr = np.where(is_gold, 32.0 + lum * 45.0, nr)
    ng = np.where(is_gold, 168.0 + lum * 72.0, ng)
    nb = np.where(is_gold, 240.0 + lum * 15.0, nb)

    h, w = r.shape
    xs = np.linspace(0.0, 1.0, w, dtype=np.float32)[None, :]
    ys = np.linspace(0.0, 1.0, h, dtype=np.float32)[:, None]
    diamond = (np.abs(xs - 0.50) / 0.022 + np.abs(ys - 0.57) / 0.042) <= 1.0
    diamond = diamond & (a > 128)
    nr = np.where(diamond, 46.0, nr)
    ng = np.where(diamond, 206.0, ng)
    nb = np.where(diamond, 255.0, nb)
    return np.stack([nr, ng, nb, a], axis=-1)


def recolor_white_mantle(arr):
    """Keep 100% crisp gold borders of the snow-white mantle; recolor the 4 brown chest straps into sleek obsidian-gold clasps instead of punching alpha holes!"""
    r, g, b, a = arr[..., 0], arr[..., 1], arr[..., 2], arr[..., 3]
    h, w = r.shape
    xs = np.linspace(0.0, 1.0, w, dtype=np.float32)[None, :]
    ys = np.linspace(0.0, 1.0, h, dtype=np.float32)[:, None]

    in_strap_zone = (xs > 0.445) & (xs < 0.555) & (ys > 0.40) & (ys < 0.87)
    is_brown_leather = in_strap_zone & (r > b + 26) & (r < 185) & (g < 142)
    lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255.0

    is_white_cloth = (r > 200) & (g > 200) & (b > 195)
    nr = np.where(is_brown_leather, 18.0 + lum * 20.0, np.where(is_white_cloth, np.clip(r * 0.99, 0, 255), r))
    ng = np.where(is_brown_leather, 24.0 + lum * 26.0, np.where(is_white_cloth, np.clip(g * 1.00, 0, 255), g))
    nb = np.where(is_brown_leather, 38.0 + lum * 38.0, np.where(is_white_cloth, np.clip(b * 1.03 + 6, 0, 255), b))
    return np.stack([nr, ng, nb, a], axis=-1)


def recolor_collar_cuffs_ribbons(arr):
    r, g, b, a = arr[..., 0], arr[..., 1], arr[..., 2], arr[..., 3]
    is_gold = (r > b + 15) & (r > 130)
    is_light_flower = (r > 205) & (g > 205) & (b > 190)
    lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255.0

    is_mid_blue = (b > r + 18) & (lum > 0.24)
    nr = np.where(is_mid_blue, 18.0 + lum * 28.0, 16.0 + lum * 22.0)
    ng = np.where(is_mid_blue, 142.0 + lum * 68.0, 20.0 + lum * 28.0)
    nb = np.where(is_mid_blue, 232.0 + lum * 23.0, 34.0 + lum * 46.0)

    nr = np.where(is_light_flower, 24.0, np.where(is_gold, r, nr))
    ng = np.where(is_light_flower, 165.0, np.where(is_gold, g, ng))
    nb = np.where(is_light_flower, 246.0, np.where(is_gold, b, nb))
    return np.stack([nr, ng, nb, a], axis=-1)


def recolor_body_stockings_obsidian(arr):
    r, g, b, a = arr[..., 0], arr[..., 1], arr[..., 2], arr[..., 3]
    h = r.shape[0]
    ys = np.linspace(0.0, 1.0, h, dtype=np.float32)[:, None]
    is_stocking = (ys > 0.52) & ((r - b) < 18.0) & (r > 150.0)
    lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255.0
    nr = np.where(is_stocking, 22.0 + lum * 18.0, r)
    ng = np.where(is_stocking, 25.0 + lum * 20.0, g)
    nb = np.where(is_stocking, 36.0 + lum * 28.0, b)
    return np.stack([nr, ng, nb, a], axis=-1)


def recolor_dark_obsidian_cloth(arr, cyan_accent=False):
    r, g, b, a = arr[..., 0], arr[..., 1], arr[..., 2], arr[..., 3]
    lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255.0
    is_gold_trim = (r > b + 35) & (g > 135) & (r > 165)
    nr = 18.0 + lum * 24.0
    ng = 22.0 + lum * 28.0
    nb = 34.0 + lum * 42.0
    if cyan_accent:
        nr = np.where(is_gold_trim, 28.0, nr)
        ng = np.where(is_gold_trim, 176.0, ng)
        nb = np.where(is_gold_trim, 248.0, nb)
    return np.stack([nr, ng, nb, a], axis=-1)


def get_mtoon_main_image(mat):
    if not mat:
        return None
    m1 = getattr(mat.vrm_addon_extension, "mtoon1", None)
    if m1 and m1.pbr_metallic_roughness.base_color_texture.index.source:
        return m1.pbr_metallic_roughness.base_color_texture.index.source
    if not mat.node_tree:
        return None
    for n in mat.node_tree.nodes:
        if n.type == "TEX_IMAGE" and n.image and ("MainTexture" in n.name or "LitColor" in n.name):
            return n.image
    return None


def create_solid_texture_mat(name, rgba, emissive=False):
    img = bpy.data.images.new(f"{name}_Tex", width=32, height=32, alpha=True)
    px = np.tile(np.array(rgba, dtype=np.float32), (32 * 32, 1)).ravel()
    img.pixels.foreach_set(px)
    out_p = os.path.join(WORK_TEX_DIR, f"{name}.png")
    img.filepath_raw = out_p
    img.file_format = "PNG"
    img.save()
    bpy.data.images.remove(img)

    loaded = bpy.data.images.load(out_p)
    loaded.pack()

    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    tex = nt.nodes.new("ShaderNodeTexImage")
    tex.image = loaded

    if emissive:
        em = nt.nodes.new("ShaderNodeEmission")
        em.inputs["Strength"].default_value = 1.8
        nt.links.new(tex.outputs["Color"], em.inputs["Color"])
        nt.links.new(em.outputs["Emission"], out.inputs["Surface"])
    else:
        bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
        bsdf.inputs["Roughness"].default_value = 0.25
        bsdf.inputs["Metallic"].default_value = 0.72 if "Obsidian" in name else 0.15
        nt.links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])
        nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
    return mat


print("=== [1/4] Extracting 23.vrm Crystalline Glacial-Cyan Eye Iris PNG ===")
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.preferences.addon_enable(module="bl_ext.user_default.vrm")
bpy.ops.import_scene.vrm(filepath=os.path.join(SCRATCH_PARTS, "23.vrm"))
face23 = [o for o in bpy.data.objects if o.type == "MESH" and "Face" in o.name][0]
morgan_iris_path = os.path.join(WORK_TEX_DIR, "mod_crystalline_cyan_iris.png")
for ms in face23.material_slots:
    if ms.material and "EyeIris" in ms.material.name:
        img = get_mtoon_main_image(ms.material)
        if img:
            set_img_arr_topdown(img, recolor_iris_to_morgan_cyan(get_img_arr_topdown(img)), "crystalline_cyan_iris")

print("=== [2/4] Loading Single Unified 30.vrm Scene (100% Native VRM/MToon + 58 Blendshapes + 86 SpringBones) ===")
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.preferences.addon_enable(module="bl_ext.user_default.vrm")
bpy.ops.import_scene.vrm(filepath=os.path.join(SCRATCH_PARTS, "30.vrm"))

arm30 = [o for o in bpy.data.objects if o.type == "ARMATURE"][0]
body30 = [o for o in bpy.data.objects if o.type == "MESH" and "Body" in o.name][0]
face30 = [o for o in bpy.data.objects if o.type == "MESH" and "Face" in o.name][0]
hair30 = [o for o in bpy.data.objects if o.type == "MESH" and "Hair" in o.name][0]

# 1. Remove ONLY the top cowlick antenna (N00_000_Hair_00_HAIR_05) from 30.vrm's native multi-strand Hair!
ahoge_slots = {
    idx for idx, ms in enumerate(hair30.material_slots)
    if ms.material and "HAIR_05" in ms.material.name
}
bm_h = bmesh.new()
bm_h.from_mesh(hair30.data)
ahoge_faces = [f for f in bm_h.faces if f.material_index in ahoge_slots]
print(f"Removed {len(ahoge_faces)} cowlick (ahoge) faces from native Hair")
bmesh.ops.delete(bm_h, geom=ahoge_faces, context="FACES")

# Sculpt long flowing platinum-silver High Ponytail ribbons right into hair30 using slot 0 (genuine VRM/MToon HAIR_01!)
# so her voluminous high ponytail shares the EXACT same MToon cel-shaded platinum-silver shader & sways with back-hair SpringBones!
uv_layer = bm_h.loops.layers.uv.verify()
hair_inv = hair30.matrix_world.inverted()
for ribbon_idx, (ang_spread, width_top, length_z, curve_back) in enumerate([
    (0.0,   0.068, 0.58, 0.12),   # Center thick royal ponytail plume
    (-0.38, 0.048, 0.54, 0.10),   # Left flowing silver lock
    (0.38,  0.048, 0.54, 0.10),   # Right flowing silver lock
    (-0.68, 0.034, 0.48, 0.08),   # Outer left fairy ribbon strand
    (0.68,  0.034, 0.48, 0.08),   # Outer right fairy ribbon strand
]):
    segs_v = 14
    segs_u = 5
    grid_verts = []
    for iv in range(segs_v + 1):
        tv = iv / segs_v
        taper = math.sin(min(1.0, tv * 2.4) * math.pi * 0.5) * (1.0 - tv * 0.82)
        if tv < 0.08:
            taper = 0.45 + tv * 4.5
        w_cur = width_top * max(0.06, taper)
        # World-space coordinates directly behind Black Satin Bow (y=+0.098, z=1.392 -> cascading down behind back!)
        arch_y = 0.098 + math.sin(tv * math.pi * 0.72) * curve_back + tv * 0.06
        drop_z = 1.395 + math.sin(tv * math.pi) * 0.020 - (tv ** 1.12) * length_z
        cx = math.sin(ang_spread) * (0.025 + tv * 0.16)
        row = []
        for iu in range(segs_u + 1):
            tu = iu / segs_u - 0.5
            vx = cx + math.cos(ang_spread * 0.5) * (tu * w_cur)
            vy = arch_y - (1.0 - 4.0 * tu * tu) * 0.011 + math.sin(ang_spread * 0.5) * (tu * w_cur * 0.4)
            vz = drop_z
            v = bm_h.verts.new(hair_inv @ Vector((vx, vy, vz)))
            row.append((v, iu / segs_u, tv))
        grid_verts.append(row)
    for iv in range(segs_v):
        for iu in range(segs_u):
            v00, u00, t00 = grid_verts[iv][iu]
            v10, u10, t10 = grid_verts[iv][iu + 1]
            v11, u11, t11 = grid_verts[iv + 1][iu + 1]
            v01, u01, t01 = grid_verts[iv + 1][iu]
            f = bm_h.faces.new((v00, v10, v11, v01))
            f.material_index = 0
            f.smooth = True
            uvs = [(u00, 1.0 - t00), (u10, 1.0 - t10), (u11, 1.0 - t11), (u01, 1.0 - t01)]
            for loop, uv_pt in zip(f.loops, uvs):
                loop[uv_layer].uv = uv_pt

bm_h.to_mesh(hair30.data)
bm_h.free()

# Skin new ponytail vertices cleanly 100% to J_Bip_C_Head (zero front-bang SpringBone pull!)
vg_head = hair30.vertex_groups.get("J_Bip_C_Head") or hair30.vertex_groups.new(name="J_Bip_C_Head")
for idx, v in enumerate(hair30.data.vertices):
    if len(v.groups) == 0:
        vg_head.add([idx], 1.0, "REPLACE")

# Recolor ALL native Hair materials (and remove gold-brown specular emission maps _22/_24/_26/_30!) -> Luminous Platinum Silver!
processed_hair_imgs = {}
for idx, ms in enumerate(hair30.material_slots):
    mat = ms.material
    if not mat:
        continue
    m1 = mat.vrm_addon_extension.mtoon1
    ext = m1.extensions.vrmc_materials_mtoon
    m1.pbr_metallic_roughness.base_color_factor = (0.98, 0.99, 1.0, 1.0)
    ext.shade_color_factor = (0.85, 0.88, 0.95)
    m1.emissive_texture.index.source = None
    m1.emissive_factor = (0.04, 0.05, 0.07)
    b_src = m1.pbr_metallic_roughness.base_color_texture.index.source
    if b_src:
        if b_src.name not in processed_hair_imgs:
            processed_hair_imgs[b_src.name] = set_img_arr_topdown(
                b_src, recolor_hair_to_morgan_silver(get_img_arr_topdown(b_src)), f"m30_hair_{idx}"
            )
        new_t = processed_hair_imgs[b_src.name]
        m1.pbr_metallic_roughness.base_color_texture.index.source = new_t
        ext.shade_multiply_texture.index.source = new_t

print("=== [3/4] Recoloring Royal Gown, Platinum HairBack, Crystalline Cyan Eyes & Sculpting Centered Crown/Bow/Choker ===")
# Strip ONLY diagonal brown leather belt (Tops_01_CLOTH_04) and shoe flower (Shoes_01_CLOTH_03)
remove_slots = {
    idx for idx, ms in enumerate(body30.material_slots)
    if ms.material and ("Tops_01_CLOTH_04" in ms.material.name or "Shoes_01_CLOTH_03" in ms.material.name)
}
bm_body = bmesh.new()
bm_body.from_mesh(body30.data)
bmesh.ops.delete(bm_body, geom=[f for f in bm_body.faces if f.material_index in remove_slots], context="FACES")
bm_body.to_mesh(body30.data)
bm_body.free()

for ms in body30.material_slots:
    mat = ms.material
    if not mat:
        continue
    mname = mat.name
    m1 = mat.vrm_addon_extension.mtoon1
    ext = m1.extensions.vrmc_materials_mtoon
    b_src = get_mtoon_main_image(mat)
    if not b_src:
        continue
    arr = get_img_arr_topdown(b_src)
    if "HairBack_00_HAIR" in mname:
        nt = set_img_arr_topdown(b_src, recolor_hair_to_morgan_silver(arr), "hairback_silver")
        m1.pbr_metallic_roughness.base_color_texture.index.source = nt
        ext.shade_multiply_texture.index.source = nt
        m1.emissive_texture.index.source = None
    elif "Tops_01_CLOTH_01" in mname:
        nt = set_img_arr_topdown(b_src, recolor_inner_dress_obsidian_cyan(arr), "inner_dress")
        m1.pbr_metallic_roughness.base_color_texture.index.source = nt
        ext.shade_multiply_texture.index.source = nt
    elif "Tops_01_CLOTH_02" in mname:
        nt = set_img_arr_topdown(b_src, recolor_white_mantle(arr), "white_mantle")
        m1.pbr_metallic_roughness.base_color_texture.index.source = nt
        ext.shade_multiply_texture.index.source = nt
    elif "Tops_01_CLOTH_03" in mname:
        nt = set_img_arr_topdown(b_src, recolor_collar_cuffs_ribbons(arr), "cuffs_ribbons")
        m1.pbr_metallic_roughness.base_color_texture.index.source = nt
        ext.shade_multiply_texture.index.source = nt
    elif "Body_00_SKIN" in mname:
        nt = set_img_arr_topdown(b_src, recolor_body_stockings_obsidian(arr), "body_skin_stockings")
        m1.pbr_metallic_roughness.base_color_texture.index.source = nt
        ext.shade_multiply_texture.index.source = nt
    elif "Onepiece_00_CLOTH" in mname:
        nt = set_img_arr_topdown(b_src, recolor_dark_obsidian_cloth(arr, cyan_accent=True), "onepiece_garter")
        m1.pbr_metallic_roughness.base_color_texture.index.source = nt
        ext.shade_multiply_texture.index.source = nt
    elif "Shoes_01_CLOTH" in mname:
        nt = set_img_arr_topdown(b_src, recolor_dark_obsidian_cloth(arr, cyan_accent=True), f"shoes_{mname[-10:]}")
        m1.pbr_metallic_roughness.base_color_texture.index.source = nt
        ext.shade_multiply_texture.index.source = nt

for ms in face30.material_slots:
    mat = ms.material
    if not mat:
        continue
    m1 = mat.vrm_addon_extension.mtoon1
    ext = m1.extensions.vrmc_materials_mtoon
    if "EyeIris" in mat.name and os.path.exists(morgan_iris_path):
        old_img = get_mtoon_main_image(mat)
        if old_img:
            new_iris = bpy.data.images.load(morgan_iris_path)
            new_iris.colorspace_settings.name = old_img.colorspace_settings.name
            new_iris.pack()
            old_img.user_remap(new_iris)
            m1.pbr_metallic_roughness.base_color_texture.index.source = new_iris
            ext.shade_multiply_texture.index.source = new_iris
    elif "FaceBrow" in mat.name:
        b_img = get_mtoon_main_image(mat)
        if b_img:
            nb = set_img_arr_topdown(b_img, recolor_hair_to_morgan_silver(get_img_arr_topdown(b_img)), "morgan_brow")
            m1.pbr_metallic_roughness.base_color_texture.index.source = nb
            ext.shade_multiply_texture.index.source = nb

# Sculpt symmetrical 5-spire Obsidian & Cyan Gothic Crown + Centered Symmetrical Black Satin Ponytail Bow + Azure Choker!
mat_obsidian = create_solid_texture_mat("Morgan_Obsidian_Crown", (0.075, 0.09, 0.145, 1.0))
mat_cyan_gem = create_solid_texture_mat("Morgan_Cyan_Crystal", (0.20, 0.82, 1.0, 1.0), emissive=True)
mat_satin_bow = create_solid_texture_mat("Morgan_Black_Satin", (0.075, 0.09, 0.13, 1.0))
mat_choker = create_solid_texture_mat("Morgan_Azure_Choker", (0.07, 0.56, 0.92, 1.0))

bm = bmesh.new()


def add_part(mesh_tmp, mat_idx, xform):
    b2 = bmesh.new()
    b2.from_mesh(mesh_tmp)
    bmesh.ops.transform(b2, matrix=xform, verts=b2.verts)
    for f in b2.faces:
        f.material_index = mat_idx
        f.smooth = True
    t = bpy.data.meshes.new("_tmp")
    b2.to_mesh(t)
    b2.free()
    bm.from_mesh(t)
    bpy.data.meshes.remove(t)


bpy.ops.mesh.primitive_torus_add(major_radius=0.072, minor_radius=0.0065, major_segments=36, minor_segments=12)
tor_obj = bpy.context.active_object
crown_base = Matrix.Translation((0.0, -0.010, 1.454)) @ Euler((0.14, 0.0, 0.0)).to_matrix().to_4x4()
add_part(tor_obj.data, 0, crown_base @ Matrix.Scale(1.06, 4, (0, 1, 0)))
bpy.data.objects.remove(tor_obj, do_unlink=True)

for ang, h, rad in [
    (0.0, 0.094, 0.0138),
    (-0.46, 0.070, 0.0110),
    (0.46, 0.070, 0.0110),
    (-0.92, 0.050, 0.0092),
    (0.92, 0.050, 0.0092),
]:
    sx = math.sin(ang) * 0.072
    sy = -math.cos(ang) * 0.076
    bpy.ops.mesh.primitive_cone_add(vertices=4, radius1=rad, radius2=0.001, depth=h)
    c_obj = bpy.context.active_object
    sp_mat = (
        crown_base
        @ Matrix.Translation((sx, sy, h * 0.48))
        @ Euler((-0.10 * math.cos(ang), -0.14 * math.sin(ang), ang + math.pi / 4)).to_matrix().to_4x4()
    )
    add_part(c_obj.data, 0, sp_mat)
    bpy.data.objects.remove(c_obj, do_unlink=True)

    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=1, radius=rad * 0.68)
    g_obj = bpy.context.active_object
    gm_mat = (
        crown_base
        @ Matrix.Translation((sx * 1.05, sy * 1.05, h * 0.34))
        @ Matrix.Scale(0.65, 4, (1, 0, 0))
        @ Matrix.Scale(1.45, 4, (0, 0, 1))
        @ Matrix.Scale(0.45, 4, (0, 1, 0))
    )
    add_part(g_obj.data, 1, gm_mat)
    bpy.data.objects.remove(g_obj, do_unlink=True)

# Symmetrical Tapered Black Satin Ponytail Ribbon Bow tucked neatly behind head (z=1.392, y=+0.092)
bow_center = Matrix.Translation((0.0, 0.092, 1.392)) @ Euler((-0.08, 0.0, 0.0)).to_matrix().to_4x4()
for side in (-1, 1):
    # Tapered cone-prism ribbon loop (narrow at center knot, flared softly at outer ribbon edge!)
    bpy.ops.mesh.primitive_cone_add(vertices=4, radius1=0.044, radius2=0.010, depth=0.115)
    w_obj = bpy.context.active_object
    wm = (
        bow_center
        @ Matrix.Translation((side * 0.068, -0.008, 0.006))
        @ Euler((0.0, -side * (math.pi / 2 - 0.16), 0.0)).to_matrix().to_4x4()
        @ Matrix.Scale(0.28, 4, (0, 1, 0))
    )
    add_part(w_obj.data, 2, wm)
    bpy.data.objects.remove(w_obj, do_unlink=True)

    bpy.ops.mesh.primitive_cone_add(vertices=4, radius1=0.024, radius2=0.008, depth=0.115)
    t_obj = bpy.context.active_object
    tm = (
        bow_center
        @ Matrix.Translation((side * 0.056, -0.004, -0.058))
        @ Euler((math.pi + 0.08, side * 0.34, math.pi / 4)).to_matrix().to_4x4()
        @ Matrix.Scale(0.25, 4, (0, 1, 0))
    )
    add_part(t_obj.data, 2, tm)
    bpy.data.objects.remove(t_obj, do_unlink=True)

bpy.ops.mesh.primitive_uv_sphere_add(segments=14, ring_count=10, radius=0.018)
k_obj = bpy.context.active_object
add_part(k_obj.data, 2, bow_center)
bpy.data.objects.remove(k_obj, do_unlink=True)

acc_mesh = bpy.data.meshes.new("Morgan_Crown_Mesh")
bm.to_mesh(acc_mesh)
bm.free()
acc_obj = bpy.data.objects.new("Morgan_Crown", acc_mesh)
bpy.context.scene.collection.objects.link(acc_obj)
for m in (mat_obsidian, mat_cyan_gem, mat_satin_bow):
    acc_obj.data.materials.append(m)

acc_obj.parent = arm30
mod = acc_obj.modifiers.new(name="Armature", type="ARMATURE")
mod.object = arm30
vg = acc_obj.vertex_groups.new(name="J_Bip_C_Head")
vg.add(list(range(len(acc_mesh.vertices))), 1.0, "REPLACE")

bpy.ops.mesh.primitive_torus_add(major_radius=0.036, minor_radius=0.0058, major_segments=28, minor_segments=10)
chk_obj = bpy.context.active_object
chk_obj.name = "Morgan_Choker"
chk_bm = bmesh.new()
chk_bm.from_mesh(chk_obj.data)
bmesh.ops.transform(
    chk_bm,
    matrix=Matrix.Translation((0.0, -0.006, 1.285)) @ Euler((0.05, 0.0, 0.0)).to_matrix().to_4x4(),
    verts=chk_bm.verts,
)
for f in chk_bm.faces:
    f.smooth = True
chk_bm.to_mesh(chk_obj.data)
chk_bm.free()
chk_obj.data.materials.append(mat_choker)
chk_obj.parent = arm30
cmod = chk_obj.modifiers.new(name="Armature", type="ARMATURE")
cmod.object = arm30
cvg = chk_obj.vertex_groups.new(name="J_Bip_C_Neck")
cvg.add(list(range(len(chk_obj.data.vertices))), 1.0, "REPLACE")

vrm_ext = getattr(arm30.data, "vrm_addon_extension", None)
if vrm_ext and hasattr(vrm_ext, "vrm0"):
    vrm_ext.vrm0.meta.title = "Morgan le Fay (AetherMate Multi-Part VRM)"
    vrm_ext.vrm0.meta.author = "AetherMate"
    vrm_ext.vrm0.meta.version = "3.0"

print("=== [4/4] Exporting Final Multi-Part MToon VRM -> assets/morgan_3d.vrm ===")
bpy.ops.export_scene.vrm(filepath=OUT_VRM, armature_object_name=arm30.name)
print("Exported VRM size:", round(os.path.getsize(OUT_VRM) / 1e6, 2), "MB ->", OUT_VRM)
