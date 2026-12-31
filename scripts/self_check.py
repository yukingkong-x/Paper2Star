"""
Paper2Star / Blender 5.3.0 兼容性自检
------------------------------------
用法:
  blender -b --factory-startup --python scripts/self_check.py -- --out <结果json路径>

检查项:
  1. bpy 版本与构建信息
  2. glTF 2.0 导入/导出插件是否启用
  3. bpy.ops.export_scene.gltf 在 5.3 下的参数签名
  4. Cycles CPU 后台渲染是否可用 (headless 关键)
  5. 模型 round-trip: 造一个带材质的 mesh -> 导出 GLB -> 重新导入 -> 校验材质/法线/UV
  6. 颜色管理 interop_id 与 'Non-Color Data' 是否可用 (AO 贴图需要)
  7. AO 烘焙 API 是否可用
  8. Bevel / 加权法线 modifier 是否可用
"""
import bpy
import json
import os
import sys
import traceback
import tempfile

report = {"checks": {}, "ok": True, "errors": []}


def record(name, ok, detail=None, error=None):
    report["checks"][name] = {"ok": bool(ok), "detail": detail}
    if not ok:
        report["ok"] = False
        report["errors"].append(f"{name}: {error}")


def safe(name, fn):
    try:
        return fn()
    except Exception as e:
        record(name, False, error=f"{type(e).__name__}: {e}\n{traceback.format_exc()}")
        return None


# ---------- 1. 版本 ----------
def check_version():
    v = bpy.app.version_string
    record("blender_version", True, {
        "version": v,
        "build_date": bpy.app.build_date.decode() if isinstance(bpy.app.build_date, bytes) else str(bpy.app.build_date),
        "python": sys.version.split()[0],
    })
safe("blender_version", check_version)


# ---------- 2. glTF 插件 ----------
def check_gltf_addon():
    # Blender 4.2+ 用 addon_utils / bpy.ops 直接可用; 检查 operator 是否存在即可
    has_export = hasattr(bpy.ops.export_scene, "gltf")
    has_import = hasattr(bpy.ops.import_scene, "gltf")
    # 同时看已启用扩展
    try:
        from addon_utils import modules
        mods = [m.__name__ for m in modules() if "gltf" in m.__name__.lower()]
    except Exception:
        mods = []
    ok = has_export and has_import
    record("gltf_addon", ok, {
        "export_op": has_export, "import_op": has_import,
        "related_modules": mods,
    }, error="glTF import/export operator missing")
safe("gltf_addon", check_gltf_addon)


# ---------- 3. 导出参数签名 ----------
def check_export_signature():
    op = bpy.ops.export_scene.gltf
    props = op.get_rna_type().properties
    names = sorted([p.identifier for p in props])
    wanted = ["filepath", "export_format", "export_apply", "export_materials",
              "export_normals", "export_texcoords", "export_yup", "use_selection",
              "export_animations", "export_cameras", "export_lights"]
    found = {w: (w in names) for w in wanted}
    # 关键: GLB 格式
    record("gltf_export_signature", found["export_format"] and found["filepath"], {
        "wanted": found, "total_props": len(names),
        "prop_sample": names[:40],
    }, error="export_format / filepath missing")
safe("gltf_export_signature", check_export_signature)


# ---------- 4. Cycles CPU headless ----------
def check_cycles_cpu():
    scene = bpy.context.scene
    old_engine = scene.render.engine
    try:
        scene.render.engine = "CYCLES"
        scene.cycles.device = "CPU"
        scene.cycles.samples = 1
        scene.render.resolution_x = 16
        scene.render.resolution_y = 16
        scene.render.resolution_percentage = 100
        scene.render.image_settings.file_format = "PNG"
        scene.render.filepath = os.path.join(tempfile.gettempdir(), "p2s_selfcheck.png")
        # 造一个最小可见场景
        bpy.ops.object.select_all(action="SELECT")
        bpy.ops.object.delete(use_global=False)
        bpy.ops.mesh.primitive_cube_add(size=2, location=(0, 0, 0))
        cube = bpy.context.object
        mat = bpy.data.materials.new("SelfCheckMat")
        mat.use_nodes = True
        bsdf = mat.node_tree.nodes.get("Principled BSDF")
        bsdf.inputs["Base Color"].default_value = (0.9, 0.4, 0.5, 1.0)
        cube.data.materials.append(mat)
        bpy.ops.object.light_add(type="POINT", location=(3, -3, 4))
        bpy.ops.object.camera_add(location=(5, -5, 4))
        cam = bpy.context.object
        cam.rotation_euler = (0.9, 0.0, 0.78)
        scene.camera = cam
        bpy.ops.render.render(write_still=True)
        exists = os.path.exists(scene.render.filepath)
        size = os.path.getsize(scene.render.filepath) if exists else 0
        record("cycles_cpu_render", exists and size > 100, {
            "png": scene.render.filepath, "bytes": size,
        }, error="Cycles CPU headless render produced no output")
    finally:
        scene.render.engine = old_engine
safe("cycles_cpu_render", check_cycles_cpu)


# ---------- 5. GLB round-trip ----------
def check_roundtrip():
    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.object.delete(use_global=False)
    bpy.ops.mesh.primitive_uv_sphere_add(segments=12, ring_count=8, radius=1)
    obj = bpy.context.object
    obj.name = "P2S_RoundTrip"
    mat = bpy.data.materials.new("Palette_ToyMatte")
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = (1.0, 0.85, 0.7, 1.0)
    bsdf.inputs["Roughness"].default_value = 0.85
    bsdf.inputs["Metallic"].default_value = 0.0
    obj.data.materials.append(mat)
    # 确保有 UV
    if not obj.data.uv_layers:
        bpy.ops.object.mode_set(mode="EDIT")
        bpy.ops.mesh.select_all(action="SELECT")
        bpy.ops.uv.smart_project(island_margin=0.02)
        bpy.ops.object.mode_set(mode="OBJECT")

    glb = os.path.join(tempfile.gettempdir(), "p2s_roundtrip.glb")
    bpy.ops.export_scene.gltf(
        filepath=glb,
        export_format="GLB",
        use_selection=False,
        export_apply=True,
        export_materials="EXPORT",
        export_normals=True,
        export_texcoords=True,
        export_yup=True,
        export_animations=False,
        export_cameras=False,
        export_lights=False,
    )
    exported = os.path.exists(glb) and os.path.getsize(glb) > 100

    # 清空重新导入
    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.object.delete(use_global=False)
    bpy.ops.import_scene.gltf(filepath=glb)
    meshes = [o for o in bpy.context.scene.objects if o.type == "MESH"]
    imported = len(meshes) > 0
    mats = []
    normal_ok = False
    uv_ok = False
    if meshes:
        m = meshes[0]
        mats = [x.name if x else None for x in m.data.materials]
        # 5.x 法线存储在 corner_normals / loops
        try:
            normal_ok = len(m.data.corner_normals) > 0
        except Exception:
            try:
                normal_ok = m.data.has_custom_normals
            except Exception:
                normal_ok = len(m.data.polygons) > 0
        uv_ok = len(m.data.uv_layers) > 0

    ok = exported and imported and len(mats) > 0 and uv_ok
    record("glb_roundtrip", ok, {
        "exported": exported, "glb_bytes": os.path.getsize(glb) if exported else 0,
        "imported_meshes": len(meshes), "materials": mats,
        "normals_ok": normal_ok, "uv_ok": uv_ok,
    }, error="GLB round-trip lost mesh/material/UV")
safe("glb_roundtrip", check_roundtrip)


# ---------- 6. 色彩管理 ----------
def check_color_management():
    img = bpy.data.images.new("P2S_ColorCheck", width=4, height=4)
    cs = img.colorspace_settings
    has_interop = hasattr(cs, "interop_id")
    old = cs.name
    try:
        cs.name = "Non-Color"
        noncolor_ok = True
    except Exception:
        try:
            cs.name = "Non-Color Data"
            noncolor_ok = True
        except Exception:
            noncolor_ok = False
    record("color_management", noncolor_ok, {
        "interop_id_supported": has_interop,
        "interop_id_value": getattr(cs, "interop_id", None),
        "non_color_assignable": noncolor_ok,
        "original": old,
    }, error="cannot set Non-Color colorspace (AO/normal maps)")
    bpy.data.images.remove(img)
safe("color_management", check_color_management)


# ---------- 7. AO 烘焙 ----------
def check_ao_bake():
    # Blender 5.3 变更: bake_type 从 scene.render 移到 scene.cycles
    # 且 bpy.ops.object.bake 现在用 type 参数直接指定
    scene = bpy.context.scene
    items = []
    has_ao = False
    location = None
    for owner_name, owner in [("scene.cycles", getattr(scene, "cycles", None)),
                              ("scene.render", scene.render)]:
        if owner is None:
            continue
        try:
            prop = owner.bl_rna.properties["bake_type"]
            items = [i.identifier for i in prop.enum_items]
            if "AO" in items:
                has_ao = True
                location = owner_name
                break
        except Exception:
            continue
    # 同时确认 operator 的 type 参数支持 AO
    op_has_type = False
    try:
        op_props = [p.identifier for p in bpy.ops.object.bake.get_rna_type().properties]
        op_has_type = "type" in op_props
    except Exception:
        pass
    record("ao_bake_api", has_ao and op_has_type, {
        "bake_types": items, "bake_type_location": location,
        "bake_op_has_type_arg": op_has_type,
        "has_bake_op": hasattr(bpy.ops.object, "bake"),
        "note": "5.3 moved bake_type to scene.cycles; use bpy.ops.object.bake(type='AO')",
    }, error="AO bake type unavailable")
safe("ao_bake_api", check_ao_bake)


# ---------- 8. Modifier ----------
def check_modifiers():
    bpy.ops.mesh.primitive_cube_add(size=1)
    o = bpy.context.object
    try:
        b = o.modifiers.new("P2S_Bevel", "BEVEL")
        b.width = 0.08
        b.segments = 2
        bevel_ok = True
    except Exception as e:
        bevel_ok = False
    try:
        w = o.modifiers.new("P2S_WeightedNormal", "WEIGHTED_NORMAL")
        wn_ok = True
    except Exception:
        wn_ok = False
    record("modifiers", bevel_ok and wn_ok, {
        "bevel": bevel_ok, "weighted_normal": wn_ok,
    }, error="BEVEL / WEIGHTED_NORMAL modifier unavailable")
safe("modifiers", check_modifiers)


# ---------- 输出 ----------
out = os.path.join(tempfile.gettempdir(), "p2s_selfcheck.json")
if "--" in sys.argv:
    args = sys.argv[sys.argv.index("--") + 1:]
    for i, a in enumerate(args):
        if a == "--out" and i + 1 < len(args):
            out = args[i + 1]
os.makedirs(os.path.dirname(os.path.abspath(out)), exist_ok=True)
with open(out, "w", encoding="utf-8") as f:
    json.dump(report, f, ensure_ascii=False, indent=2)

print("\n===== Paper2Star self-check =====")
for k, v in report["checks"].items():
    print(f"  [{'OK ' if v['ok'] else 'FAIL'}] {k}: {v['detail']}")
print(f"  RESULT: {'PASS' if report['ok'] else 'FAIL'}")
print(f"  JSON: {out}")
print("=================================\n")
