import bpy
import bmesh
import os
import math
from mathutils import Vector, Euler

BUILD_DIR = "/Users/zhangliang11/.gemini/antigravity/scratch/desk-companion/assets/morgan_3d_build"
ASSETS_DIR = "/Users/zhangliang11/.gemini/antigravity/scratch/desk-companion/assets"
RAW_GLB = os.path.join(BUILD_DIR, "morgan_raw_mesh.glb")
ATLAS_PNG = os.path.join(BUILD_DIR, "morgan_atlas_4k.png")
OUT_GLB = os.path.join(ASSETS_DIR, "morgan_true3d.glb")
PREVIEW_DIR = "/Users/zhangliang11/.gemini/antigravity/brain/6d1f0fac-e2ea-43f8-8525-aae318ac0ace/scratch"

# 1. Reset scene
bpy.ops.wm.read_factory_settings(use_empty=True)

# 2. Import raw mesh from Hunyuan3D-2mv
bpy.ops.import_scene.gltf(filepath=RAW_GLB)
meshes = [o for o in bpy.context.scene.objects if o.type == "MESH"]
if not meshes:
    raise RuntimeError("No mesh found in morgan_raw_mesh.glb")

bpy.context.view_layer.objects.active = meshes[0]
for o in meshes:
    o.select_set(True)
if len(meshes) > 1:
    bpy.ops.object.join()

obj = bpy.context.view_layer.objects.active
obj.name = "MorganBody"
bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)

# Inspect raw bounding box to verify orientation (X=width, Y=depth, Z=height)
verts_world = [obj.matrix_world @ v.co for v in obj.data.vertices]
xs = [v.x for v in verts_world]
ys = [v.y for v in verts_world]
zs = [v.z for v in verts_world]
dx, dy, dz = max(xs) - min(xs), max(ys) - min(ys), max(zs) - min(zs)
print(f"[Blender] Imported raw extents: dx={dx:.3f}, dy={dy:.3f}, dz={dz:.3f}, verts={len(obj.data.vertices)}")

# If mesh came in with Y-up instead of Z-up, rotate +90 deg X
if dy > dz * 1.25:
    print("[Blender] Rotating Y-up to Z-up")
    obj.rotation_euler = (math.radians(90), 0, 0)
    bpy.ops.object.transform_apply(rotation=True)
    verts_world = [v.co for v in obj.data.vertices]
    xs = [v.x for v in verts_world]
    ys = [v.y for v in verts_world]
    zs = [v.z for v in verts_world]
    dx, dy, dz = max(xs) - min(xs), max(ys) - min(ys), max(zs) - min(zs)

# If X (width in A-pose) < Y (depth), rotate 90 deg around Z so width is along X and front/back along Y!
if dy > dx * 1.15:
    print("[Blender] Rotating 90 deg Z so width is X and depth is Y")
    obj.rotation_euler = (0, 0, math.radians(90))
    bpy.ops.object.transform_apply(rotation=True)

# Normalize scale to 1.72m height, centered in X & Y, feet at Z=0
verts = [v.co for v in obj.data.vertices]
min_x, max_x = min(v.x for v in verts), max(v.x for v in verts)
min_y, max_y = min(v.y for v in verts), max(v.y for v in verts)
min_z, max_z = min(v.z for v in verts), max(v.z for v in verts)
H_TARGET = 1.72
s = H_TARGET / max(1e-5, (max_z - min_z))
cx = 0.5 * (min_x + max_x)
cy = 0.5 * (min_y + max_y)
for v in obj.data.vertices:
    v.co.x = (v.co.x - cx) * s
    v.co.y = (v.co.y - cy) * s
    v.co.z = (v.co.z - min_z) * s
obj.data.update()

# Smooth marching-cubes voxel stair-stepping for silky anime surface normals!
mod_weld = obj.modifiers.new("Weld", "WELD")
mod_weld.merge_threshold = 0.0003
bpy.ops.object.modifier_apply(modifier=mod_weld.name)

mod_smooth = obj.modifiers.new("Smooth", "SMOOTH")
mod_smooth.factor = 0.5
mod_smooth.iterations = 3
bpy.ops.object.modifier_apply(modifier=mod_smooth.name)

face_count = len(obj.data.polygons)
if face_count > 52000:
    mod_dec = obj.modifiers.new("Decimate", "DECIMATE")
    mod_dec.ratio = 48000.0 / face_count
    bpy.ops.object.modifier_apply(modifier=mod_dec.name)

bpy.ops.object.shade_smooth()
print(f"[Blender] Cleaned mesh: verts={len(obj.data.vertices)}, faces={len(obj.data.polygons)}")

# Recompute exact normalized bounds after cleaning
verts = [v.co for v in obj.data.vertices]
min_x, max_x = min(v.x for v in verts), max(v.x for v in verts)
min_y, max_y = min(v.y for v in verts), max(v.y for v in verts)
min_z, max_z = min(v.z for v in verts), max(v.z for v in verts)
span_x = max(1e-5, max_x - min_x)
span_z = max(1e-5, max_z - min_z)
print(f"[Blender] Normalized bounds: X=[{min_x:.3f},{max_x:.3f}], Y=[{min_y:.3f},{max_y:.3f}], Z=[{min_z:.3f},{max_z:.3f}]")

# Determine whether Front is -Y (standard Blender, glTF +Z) or +Y:
# In Hunyuan3D-2mv, front camera looks at -Y or +Y; check nose/chest vs long back ponytail/coat-tail volume in upper-back!
# Note: we allow an env override FLIP_FRONT=1 if visual inspection shows front/back swapped.
flip_front = os.environ.get("FLIP_FRONT", "0") == "1"

# 3. Orthographic Dual-Side 4K Anime UV Projection (Front -> [0..0.5], Back -> [0.5..1.0])
mesh_data = obj.data
if not mesh_data.uv_layers:
    mesh_data.uv_layers.new(name="UVMap")
uv_layer = mesh_data.uv_layers.active.data

# Exact registered bounding boxes inside 2048x2048 front/back sheets:
# Front: (478, 114, 1091 x 1820)
# Back:  (479, 114, 1090 x 1820)
for poly in mesh_data.polygons:
    ny = poly.normal.y
    is_front = (ny > 0) if flip_front else (ny <= 0)
    grazing = 1.0 - min(1.0, abs(ny) * 1.3)
    for loop_idx in poly.loop_indices:
        vi = mesh_data.loops[loop_idx].vertex_index
        v_obj = mesh_data.vertices[vi]
        co = v_obj.co
        vn = v_obj.normal

        # Local inward normal offset on grazing side polygons (pulls side thickness cleanly into limb/boot/crown interior!)
        in_x = -(0.65 * vn.x + 0.35 * poly.normal.x) * grazing * 0.016
        in_z = -(0.65 * vn.z + 0.35 * poly.normal.z) * grazing * 0.012

        nx = max(0.0, min(1.0, ((co.x + in_x) - min_x) / span_x))
        if flip_front:
            nx = 1.0 - nx
        nz = max(0.0, min(1.0, ((co.z + in_z) - min_z) / span_z))

        v_2k = 1.0 - (114.0 + (1.0 - nz) * 1820.0) / 2048.0
        if is_front:
            u_2k = (478.0 + nx * 1091.0) / 2048.0
            u = u_2k * 0.5
        else:
            u_2k = (479.0 + (1.0 - nx) * 1090.0) / 2048.0
            u = 0.5 + u_2k * 0.5
        uv_layer[loop_idx].uv = (max(0.001, min(0.999, u)), max(0.001, min(0.999, v_2k)))

# Balanced cel/anime material (no over-exposure blowout so face lineart, mouth, and icy-blue eyes stay razor-sharp!)
mat = bpy.data.materials.new(name="MorganAnimeMat")
mat.use_nodes = True
nodes = mat.node_tree.nodes
links = mat.node_tree.links
nodes.clear()

out_node = nodes.new("ShaderNodeOutputMaterial")
bsdf = nodes.new("ShaderNodeBsdfPrincipled")
bsdf.inputs["Roughness"].default_value = 0.92
if "Specular IOR Level" in bsdf.inputs:
    bsdf.inputs["Specular IOR Level"].default_value = 0.02
tex_node = nodes.new("ShaderNodeTexImage")
tex_node.image = bpy.data.images.load(ATLAS_PNG)
tex_node.extension = "EXTEND"

# Pure anime base color (Three.js applies custom Genshin 2-tone cel shader at runtime; keep glTF PBR clean!)
links.new(tex_node.outputs["Color"], bsdf.inputs["Base Color"])
links.new(bsdf.outputs["BSDF"], out_node.inputs["Surface"])

mesh_data.materials.clear()
mesh_data.materials.append(mat)

# 4. Build Full 17-Bone Humanoid Armature matching Morgan's exact A-pose proportions!
# Auto-trace arm ridge centerlines at shoulder->elbow->wrist so arm bones sit inside the exact arm geometry!
def arm_center(sign_x, z_lo, z_hi, x_min_abs=0.14):
    pts = [v.co for v in mesh_data.vertices if z_lo <= v.co.z <= z_hi and v.co.x * sign_x >= x_min_abs]
    if not pts:
        return Vector((sign_x * 0.25, 0.0, 0.5 * (z_lo + z_hi)))
    return sum(pts, Vector((0, 0, 0))) / len(pts)

H = H_TARGET  # 1.72m (crown top = 1.72, top of head ~ 1.56, chin ~ 1.36, shoulders ~ 1.28, hips ~ 0.90)
l_sh = Vector((0.11, 0.0, 1.27))
r_sh = Vector((-0.11, 0.0, 1.27))
l_el = arm_center(+1, 1.02, 1.14, 0.16)
r_el = arm_center(-1, 1.02, 1.14, 0.16)
l_wr = arm_center(+1, 0.80, 0.94, 0.30)
r_wr = arm_center(-1, 0.80, 0.94, 0.30)
l_tip = arm_center(+1, 0.70, 0.80, 0.38)
r_tip = arm_center(-1, 0.70, 0.80, 0.38)
print(f"[Blender] Traced Left Arm: sh={tuple(round(c,3) for c in l_sh)} -> el={tuple(round(c,3) for c in l_el)} -> wr={tuple(round(c,3) for c in l_wr)}")

arm_data = bpy.data.armatures.new("MorganArmatureData")
arm_obj = bpy.data.objects.new("MorganArmature", arm_data)
bpy.context.collection.objects.link(arm_obj)
bpy.context.view_layer.objects.active = arm_obj
bpy.ops.object.mode_set(mode="EDIT")

eb = arm_data.edit_bones
def add_bone(name, head, tail, parent=None):
    b = eb.new(name)
    b.head = Vector(head)
    b.tail = Vector(tail)
    if parent:
        b.parent = parent
    return b

b_hips = add_bone("hips", (0, 0, 0.88), (0, 0, 1.00))
b_spine = add_bone("spine", (0, 0, 1.00), (0, 0, 1.14), b_hips)
b_chest = add_bone("chest", (0, 0, 1.14), (0, 0, 1.28), b_spine)
b_neck = add_bone("neck", (0, 0, 1.28), (0, 0, 1.36), b_chest)
b_head = add_bone("head", (0, 0, 1.36), (0, 0, 1.70), b_neck)

b_l_sh = add_bone("leftShoulder", (0.04, 0, 1.26), l_sh, b_chest)
b_l_ua = add_bone("leftUpperArm", l_sh, l_el, b_l_sh)
b_l_la = add_bone("leftLowerArm", l_el, l_wr, b_l_ua)
b_l_hd = add_bone("leftHand", l_wr, l_tip, b_l_la)

b_r_sh = add_bone("rightShoulder", (-0.04, 0, 1.26), r_sh, b_chest)
b_r_ua = add_bone("rightUpperArm", r_sh, r_el, b_r_sh)
b_r_la = add_bone("rightLowerArm", r_el, r_wr, b_r_ua)
b_r_hd = add_bone("rightHand", r_wr, r_tip, b_r_la)

b_l_ul = add_bone("leftUpperLeg", (0.09, 0, 0.86), (0.10, 0, 0.48), b_hips)
b_l_ll = add_bone("leftLowerLeg", (0.10, 0, 0.48), (0.11, 0, 0.04), b_l_ul)
b_r_ul = add_bone("rightUpperLeg", (-0.09, 0, 0.86), (-0.10, 0, 0.48), b_hips)
b_r_ll = add_bone("rightLowerLeg", (-0.10, 0, 0.48), (-0.11, 0, 0.04), b_r_ul)

bone_segments = {b.name: (b.head.copy(), b.tail.copy()) for b in eb}
bpy.ops.object.mode_set(mode="OBJECT")

# 5. Anatomically Partitioned Smooth Capsule Skinning (100% tear-free, arms NEVER pull skirt/hair!)
obj.parent = arm_obj
mod_arm = obj.modifiers.new("Armature", "ARMATURE")
mod_arm.object = arm_obj

vgroups = {name: obj.vertex_groups.new(name=name) for name in bone_segments}

def pt_seg_dist(p: Vector, a: Vector, b: Vector) -> float:
    ab = b - a
    denom = ab.dot(ab)
    if denom < 1e-8:
        return (p - a).length
    t = max(0.0, min(1.0, (p - a).dot(ab) / denom))
    return (p - (a + ab * t)).length

for v in mesh_data.vertices:
    p = v.co
    raw_w = {}
    # Strictly separate diagonal 35-deg A-pose arm sleeves from torso/skirt/blue-ribbons!
    # At shoulder z=1.27, arm starts at |x|>0.12; at wrist z=0.85, arm is out at |x|>0.34 while coat/skirt is |x|<0.26!
    arm_inner_boundary = 0.12 + max(0.0, 1.24 - p.z) * 0.42
    in_left_arm_zone = (p.x > arm_inner_boundary) and (0.68 <= p.z <= 1.36)
    in_right_arm_zone = (p.x < -arm_inner_boundary) and (0.68 <= p.z <= 1.36)

    for bname, (a, b) in bone_segments.items():
        is_l_arm_bone = bname in ("leftShoulder", "leftUpperArm", "leftLowerArm", "leftHand")
        is_r_arm_bone = bname in ("rightShoulder", "rightUpperArm", "rightLowerArm", "rightHand")
        if is_l_arm_bone and not in_left_arm_zone:
            continue
        if is_r_arm_bone and not in_right_arm_zone:
            continue
        if (in_left_arm_zone or in_right_arm_zone) and not (is_l_arm_bone or is_r_arm_bone or bname == "chest"):
            continue
        if "Leg" in bname:
            if p.z > 0.92:
                continue
            if "left" in bname and p.x < -0.02:
                continue
            if "right" in bname and p.x > 0.02:
                continue
        elif bname == "head":
            if p.z < 1.27 or abs(p.x) > 0.24:
                continue
        d = pt_seg_dist(p, a, b)
        raw_w[bname] = 1.0 / ((d + 0.032) ** 4.0)

    if not raw_w:
        raw_w["hips"] = 1.0
    # Keep top 4 bones per vertex (glTF 2.0 standard 4-joint skinning!)
    top4 = sorted(raw_w.items(), key=lambda kv: kv[1], reverse=True)[:4]
    total_w = sum(w for _, w in top4)
    for bname, w in top4:
        nw = w / total_w
        if nw > 0.005:
            vgroups[bname].add([v.index], nw, "REPLACE")

print("[Blender] Capsule skinning complete! Exporting morgan_true3d.glb...")
bpy.ops.export_scene.gltf(
    filepath=OUT_GLB,
    export_format="GLB",
    export_yup=True,
    export_skins=True,
    export_materials="EXPORT",
)
print(f"[Blender] Exported {OUT_GLB} ({os.path.getsize(OUT_GLB) // 1024} KB)")

# 6. Render 4 Verification Angles (Front, 3/4, Back, and Posed Arm-Raise + Head-Turn) via Blender EEVEE!
scene = bpy.context.scene
avail_engines = [e.identifier for e in bpy.types.RenderSettings.bl_rna.properties["engine"].enum_items]
scene.render.engine = "BLENDER_EEVEE_NEXT" if "BLENDER_EEVEE_NEXT" in avail_engines else "BLENDER_EEVEE"
scene.render.resolution_x = 720
scene.render.resolution_y = 960
scene.render.film_transparent = False
world = bpy.data.worlds.new("PreviewWorld")
scene.world = world
world.use_nodes = True
world.node_tree.nodes["Background"].inputs[0].default_value = (0.09, 0.11, 0.17, 1.0)

# Lighting (Genshin cel preview: disable harsh raytraced self-shadows on face/bangs!)
for lname, loc, energy, col in [
    ("Key", (1.2, -2.8, 1.9), 2.1, (1.0, 0.99, 0.97)),
    ("Fill", (-1.4, -2.6, 1.3), 1.3, (0.90, 0.95, 1.0)),
    ("Rim", (0.0, 2.5, 2.1), 2.8, (0.55, 0.86, 1.0)),
]:
    ld = bpy.data.lights.new(lname, "SUN")
    ld.energy = energy
    ld.color = col
    if hasattr(ld, "use_shadow"):
        ld.use_shadow = False
    lo = bpy.data.objects.new(lname, ld)
    bpy.context.collection.objects.link(lo)
    lo.location = loc
    lo.rotation_euler = (Vector((0, 0, 1.0)) - Vector(loc)).to_track_quat("-Z", "Y").to_euler()

cam_data = bpy.data.cameras.new("Cam")
cam_data.lens = 55
cam = bpy.data.objects.new("Cam", cam_data)
bpy.context.collection.objects.link(cam)
scene.camera = cam

def render_angle(filename, cam_pos, look_at=(0, 0, 0.92)):
    cam.location = Vector(cam_pos)
    direction = Vector(look_at) - cam.location
    cam.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()
    scene.render.filepath = os.path.join(PREVIEW_DIR, filename)
    bpy.ops.render.render(write_still=True)

render_angle("morgan3d_front.png", (0.0, -3.3, 1.02))
render_angle("morgan3d_3quarter.png", (1.85, -2.75, 1.08))
render_angle("morgan3d_back.png", (0.0, 3.3, 1.02))

# Test skeletal pose (raise right arm + tilt head + bend elbow!)
bpy.context.view_layer.objects.active = arm_obj
bpy.ops.object.mode_set(mode="POSE")
pb = arm_obj.pose.bones
pb["rightUpperArm"].rotation_mode = "XYZ"
pb["rightUpperArm"].rotation_euler = (math.radians(-45), 0, math.radians(-35))
pb["rightLowerArm"].rotation_mode = "XYZ"
pb["rightLowerArm"].rotation_euler = (math.radians(-55), 0, 0)
pb["head"].rotation_mode = "XYZ"
pb["head"].rotation_euler = (math.radians(5), math.radians(-8), math.radians(15))
bpy.ops.object.mode_set(mode="OBJECT")
render_angle("morgan3d_posed.png", (1.2, -3.0, 1.05))
print("[Blender] Rendered all 4 verification images!")
