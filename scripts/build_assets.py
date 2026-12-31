"""
Paper2Star 资产统一化批处理 (Blender 5.3.0)
================================================
用法:
  blender -b --factory-startup --python scripts/build_assets.py

职责:
  1. 从 Kenney Space Kit 的 153 个 GLB 中挑选本项目需要的模型
  2. 把「全 metallic=1.0 / roughness=1.0 纯色」的原生材质，按用途重映射到
     src/config/palette.json 的三档材质 (toyMatte / semiMetal / energy)
  3. 统一加 BEVEL 圆角 + WEIGHTED_NORMAL（低模平面类跳过，避免破坏形状）
  4. 合批同用途模型为若干 scene GLB，减少 draw call
  5. 用 bpy 做几件 Kenney 没有的「有设计感的萌系造型」：
     豆荚泡泡舱 / 糖果星球 / 能量水晶 / 收集星星 / 信标光柱 / 加速环 / 路标机器人
     —— 这些不是随手 primitive，是完整造型 + 统一材质 + 圆角，避免「AI 感」
  6. 全部导出为 GLB 到 public/assets/models/

注意 Blender 5.3 变更:
  - bake_type 移到 scene.cycles（本脚本暂不烘焙 AO，改用运行时 ContactShadows）
  - colorspace 用 'Non-Color'
  - glTF 导出用 export_yup=True
"""
import bpy
import json
import os
import sys
import math
import traceback
from mathutils import Vector

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
SRC = os.path.join(ROOT, "asset-source", "kenney-space-kit", "Models", "GLTF format")
OUT = os.path.join(ROOT, "public", "assets", "models")
PALETTE = json.load(open(os.path.join(ROOT, "src", "config", "palette.json"), encoding="utf-8"))

os.makedirs(OUT, exist_ok=True)
os.makedirs(os.path.join(OUT, "props"), exist_ok=True)


def hex_to_rgba(h):
    h = h.lstrip("#")
    return tuple(int(h[i:i + 2], 16) / 255.0 for i in (0, 2, 4)) + (1.0,)


C = {k: hex_to_rgba(v["hex"]) for k, v in PALETTE["toyColors"].items()}
C["deepSpace"] = hex_to_rgba(PALETTE["background"]["deepSpace"])
TIERS = PALETTE["materialTiers"]
SHAPE = PALETTE["shapeRules"]

# ---------------------------------------------------------------- 材质工厂
_mat_cache = {}


def make_material(name, color_key, tier):
    """三档统一材质；同名复用，保证整个工程材质实例数 <= 12。"""
    cache_key = f"{color_key}:{tier}"
    if cache_key in _mat_cache:
        return _mat_cache[cache_key]
    t = TIERS[tier]
    m = bpy.data.materials.new(name=f"P2S_{cache_key}")
    m.use_nodes = True
    nt = m.node_tree
    bs = nt.nodes.get("Principled BSDF")
    bs.inputs["Base Color"].default_value = C[color_key]
    bs.inputs["Metallic"].default_value = t["metallic"]
    bs.inputs["Roughness"].default_value = t["roughness"]
    if "clearcoat" in t and "Coat Weight" in bs.inputs:
        bs.inputs["Coat Weight"].default_value = t["clearcoat"]
    if tier == "energy":
        bs.inputs["Emission Color"].default_value = C[color_key]
        bs.inputs["Emission Strength"].default_value = t["emissiveIntensity"]
    m.diffuse_color = C[color_key]
    _mat_cache[cache_key] = m
    return m


def remap(obj, mapping, default=("cream", "toyMatte")):
    """按原材质名把 mesh 的材质槽重映射。mapping: {原名前关键词: (色key, 档位)}"""
    for slot in obj.material_slots:
        src = slot.material
        raw = src.name.lower() if src else ""
        hit = None
        for key, val in mapping.items():
            if key.lower() in raw:
                hit = val
                break
        ck, tier = hit if hit else default
        slot.material = make_material(f"{ck}_{tier}", ck, tier)


def clear_scene():
    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.object.delete(use_global=False)
    for m in list(bpy.data.materials):
        if m.users == 0:
            bpy.data.materials.remove(m)


def bevel_obj(obj, width=None, segments=None):
    width = width or SHAPE["bevelWidth"]
    segments = segments or SHAPE["bevelSegments"]
    try:
        b = obj.modifiers.new("P2S_Bevel", "BEVEL")
        b.width = width
        b.segments = segments
        b.limit_method = "ANGLE"
        b.angle_limit = math.radians(30)
        bpy.context.view_layer.objects.active = obj
        bpy.ops.object.modifier_apply(modifier=b.name)
        w = obj.modifiers.new("P2S_WeightedNormal", "WEIGHTED_NORMAL")
        w.keep_sharp = True
        bpy.ops.object.modifier_apply(modifier=w.name)
        return True
    except Exception:
        return False


def import_glb(name):
    p = os.path.join(SRC, name + ".glb")
    if not os.path.exists(p):
        print(f"  !! missing {name}")
        return []
    before = set(bpy.context.scene.objects)
    bpy.ops.import_scene.gltf(filepath=p)
    return [o for o in bpy.context.scene.objects if o not in before]


def export_glb(path, objects=None):
    if objects is not None:
        bpy.ops.object.select_all(action="DESELECT")
        for o in objects:
            o.select_set(True)
        use_sel = True
    else:
        use_sel = False
    bpy.ops.export_scene.gltf(
        filepath=path,
        export_format="GLB",
        use_selection=use_sel,
        export_apply=True,
        export_materials="EXPORT",
        export_normals=True,
        export_texcoords=True,
        export_yup=True,
        export_animations=False,
        export_cameras=False,
        export_lights=False,
        export_extras=True,
    )
    print(f"  -> {os.path.relpath(path, ROOT)} ({os.path.getsize(path)} bytes)")


# ---------------------------------------------------------------- 模型清单与映射
# 结构类：金属件保留 semiMetal，白色主体走 toyMatte
STRUCT_MAP = {
    "metalred": ("coral", "toyMatte"),
    "metaldark": ("slate", "semiMetal"),
    "dark": ("slate", "semiMetal"),
    "rocktrack": ("coral", "toyMatte"),
    "rock": ("cream", "toyMatte"),
    "crystal": ("mint", "energy"),
    "metal": ("silver", "semiMetal"),
    "default": ("cream", "toyMatte"),
}
TOY_MAP = {
    "metalred": ("coral", "toyMatte"),
    "metaldark": ("slate", "toyMatte"),
    "dark": ("slate", "toyMatte"),
    "rocktrack": ("coral", "toyMatte"),
    "rock": ("cream", "toyMatte"),
    "crystal": ("mint", "energy"),
    "metal": ("cream", "toyMatte"),
    "default": ("cream", "toyMatte"),
}
ENERGY_MAP = {
    "crystal": ("mint", "energy"),
    "metalred": ("coral", "toyMatte"),
    "metal": ("sky", "semiMetal"),
    "metaldark": ("slate", "semiMetal"),
    "dark": ("slate", "semiMetal"),
    "rock": ("cream", "toyMatte"),
    "default": ("cream", "toyMatte"),
}

# 输出分组：文件名 -> (模型名列表, 映射, 是否加圆角, 统一缩放)
GROUPS = {
    "ship":            (["craft_speederA", "alien"], TOY_MAP, True, 1.0),
    "hub":             (["platform_large", "platform_center", "hangar_roundA"], STRUCT_MAP, True, 1.0),
    "roads":           (["monorail_trackStraight", "monorail_trackCornerLarge",
                         "monorail_trackSlope", "monorail_trackSupport",
                         "terrain_roadStraight", "terrain_roadCorner",
                         "terrain_roadCross", "terrain_roadSplit", "terrain_roadEnd",
                         "rail", "rail_corner", "rail_end"], STRUCT_MAP, False, 1.0),
    "station_candy":   (["hangar_roundGlass", "platform_small", "rock_crystals",
                         "rock_crystalsLargeA", "rocks_smallA", "barrel"], ENERGY_MAP, True, 1.0),
    "station_scifi":   (["hangar_largeA", "structure", "structure_detailed",
                         "machine_generator", "machine_wireless", "satelliteDish",
                         "satelliteDish_large", "rocket_baseA", "rocket_topA",
                         "turret_single", "platform_high"], STRUCT_MAP, True, 1.0),
    "station_music":   (["hangar_smallA", "hangar_roundB", "alien", "astronautA",
                         "platform_cornerRound", "stairs_short"], TOY_MAP, True, 1.0),
    "props":           (["rock", "rock_largeA", "rock_largeB", "rocks_smallB",
                         "meteor", "meteor_detailed", "crater", "barrels",
                         "pipe_ring", "pipe_straight", "crystal"] if False else
                        ["rock", "rock_largeA", "rock_largeB", "rocks_smallB",
                         "meteor", "meteor_detailed", "crater", "barrels",
                         "pipe_ring", "pipe_straight"], TOY_MAP, True, 1.0),
    "monorail_train":  (["monorail_trainFront", "monorail_trainPassenger",
                         "monorail_trainCargo", "monorail_trainFlat"], STRUCT_MAP, True, 1.0),
}

# ---------------------------------------------------------------- 萌系造型（有设计感，非随手 primitive）
def make_candy_planet():
    """糖果星球：球体 + 糖霜环 + 表面糖豆 + 顶部小旗"""
    bpy.ops.mesh.primitive_uv_sphere_add(segments=32, ring_count=20, radius=1.6, location=(0, 0, 0))
    planet = bpy.context.object
    planet.name = "CandyPlanet_Body"
    planet.data.materials.append(make_material("candy_body", "coral", "toyMatte"))
    bevel_obj(planet, 0.06, 3)

    # 糖霜环（一圈波浪）
    bpy.ops.mesh.primitive_torus_add(major_radius=1.72, minor_radius=0.16,
                                     major_segments=40, minor_segments=8,
                                     location=(0, 0, 0.15), rotation=(math.radians(18), 0, 0))
    ring = bpy.context.object
    ring.name = "CandyPlanet_Frosting"
    ring.data.materials.append(make_material("frosting", "cream", "toyMatte"))

    # 表面糖豆：三三两两成组、轻微不对称（视觉宪法 §4）
    import random
    random.seed(42)
    for i in range(14):
        a = random.uniform(0, math.tau)
        z = random.uniform(-0.9, 1.2)
        r = math.sqrt(max(0.02, 1.6 ** 2 - (z * 0.8) ** 2))
        bpy.ops.mesh.primitive_uv_sphere_add(segments=10, ring_count=6,
                                             radius=random.uniform(0.10, 0.19),
                                             location=(math.cos(a) * r, math.sin(a) * r, z))
        d = bpy.context.object
        d.name = f"CandyDot_{i}"
        key = ["lemon", "mint", "cream"][i % 3]
        d.data.materials.append(make_material(f"dot_{key}", key, "toyMatte"))

    # 顶部小旗
    bpy.ops.mesh.primitive_cylinder_add(radius=0.035, depth=0.9, location=(0, 0, 2.0))
    pole = bpy.context.object
    pole.data.materials.append(make_material("pole", "cream", "toyMatte"))
    bpy.ops.mesh.primitive_cube_add(size=1, location=(0.28, 0, 2.32))
    flag = bpy.context.object
    flag.scale = (0.55, 0.05, 0.34)
    flag.data.materials.append(make_material("flag", "lemon", "toyMatte"))
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)


def make_crystal():
    """能量水晶：八面体拉长 + 内部发光核心"""
    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=1, radius=0.5)
    o = bpy.context.object
    o.name = "EnergyCrystal"
    o.scale = (0.62, 0.62, 1.35)
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    o.data.materials.append(make_material("crystal_shell", "mint", "energy"))
    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=1, radius=0.26)
    core = bpy.context.object
    core.name = "EnergyCrystal_Core"
    core.data.materials.append(make_material("crystal_core", "cream", "energy"))


def make_star():
    """收集星星：有厚度的圆角五角星"""
    pts = []
    for i in range(10):
        a = math.pi / 2 + i * math.pi / 5
        r = 0.5 if i % 2 == 0 else 0.22
        pts.append((math.cos(a) * r, math.sin(a) * r))
    verts = [(x, y, -0.09) for x, y in pts] + [(x, y, 0.09) for x, y in pts]
    faces = [tuple(range(9, -1, -1)), tuple(range(10, 20))]
    for i in range(10):
        j = (i + 1) % 10
        faces.append((i, j, j + 10, i + 10))
    mesh = bpy.data.meshes.new("StarMesh")
    mesh.from_pydata(verts, [], faces)
    mesh.update()
    o = bpy.data.objects.new("CollectStar", mesh)
    bpy.context.collection.objects.link(o)
    o.data.materials.append(make_material("star", "lemon", "energy"))
    bpy.context.view_layer.objects.active = o
    o.select_set(True)
    bevel_obj(o, 0.045, 2)


def make_beacon():
    """信标光柱：细长发光锥 + 底座（远处只给方向，不剧透站点）"""
    bpy.ops.mesh.primitive_cone_add(vertices=12, radius1=0.42, radius2=0.10,
                                    depth=7.0, location=(0, 0, 3.5))
    cone = bpy.context.object
    cone.name = "Beacon_Column"
    cone.data.materials.append(make_material("beacon_col", "sky", "energy"))
    bpy.ops.mesh.primitive_cylinder_add(radius=0.55, depth=0.18, location=(0, 0, 0.09))
    base = bpy.context.object
    base.name = "Beacon_Base"
    base.data.materials.append(make_material("beacon_base", "slate", "semiMetal"))
    bevel_obj(base, 0.04, 2)


def make_boost_ring():
    """加速环：圆环 + 内侧发光条"""
    bpy.ops.mesh.primitive_torus_add(major_radius=1.25, minor_radius=0.16,
                                     major_segments=36, minor_segments=10)
    ring = bpy.context.object
    ring.name = "BoostRing"
    ring.data.materials.append(make_material("ring_shell", "slate", "semiMetal"))
    bpy.ops.mesh.primitive_torus_add(major_radius=1.25, minor_radius=0.075,
                                     major_segments=36, minor_segments=8)
    glow = bpy.context.object
    glow.name = "BoostRing_Glow"
    glow.data.materials.append(make_material("ring_glow", "mint", "energy"))


def make_guide_robot():
    """路标小机器人：圆脑袋 + 身体 + 两只挥手 + 眼睛，造型完整不廉价"""
    bpy.ops.mesh.primitive_uv_sphere_add(segments=20, ring_count=12, radius=0.42, location=(0, 0, 1.15))
    head = bpy.context.object
    head.name = "Robot_Head"
    head.data.materials.append(make_material("robot_head", "cream", "toyMatte"))
    bevel_obj(head, 0.04, 2)
    bpy.ops.mesh.primitive_cube_add(size=1, location=(0, 0, 0.62))
    body = bpy.context.object
    body.scale = (0.62, 0.44, 0.72)
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    body.name = "Robot_Body"
    body.data.materials.append(make_material("robot_body", "sky", "semiMetal"))
    bevel_obj(body, 0.09, 3)
    for sx in (-1, 1):
        # Blender 5.3 无 primitive_capsule_add，用圆柱 + 端球手工拼一条圆润手臂
        bpy.ops.mesh.primitive_cylinder_add(vertices=12, radius=0.10, depth=0.42,
                                            location=(sx * 0.48, 0, 0.78))
        arm = bpy.context.object
        arm.rotation_euler[1] = sx * math.radians(38)
        arm.name = f"Robot_Arm_{sx}"
        arm.data.materials.append(make_material("robot_arm", "cream", "toyMatte"))
        bevel_obj(arm, 0.045, 2)
        bpy.ops.mesh.primitive_uv_sphere_add(segments=10, ring_count=6, radius=0.075,
                                             location=(sx * 0.15, -0.37, 1.22))
        eye = bpy.context.object
        eye.name = f"Robot_Eye_{sx}"
        eye.data.materials.append(make_material("robot_eye", "slate", "toyMatte"))


def make_pod_canopy():
    """豆荚飞船泡泡舱：半球玻璃罩（造型件，运行时给 transmission）"""
    bpy.ops.mesh.primitive_uv_sphere_add(segments=28, ring_count=14, radius=0.72,
                                         location=(0, 0, 0))
    o = bpy.context.object
    o.name = "PodCanopy"
    o.scale = (1.0, 1.0, 0.78)
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    o.data.materials.append(make_material("canopy", "sky", "semiMetal"))


DESIGN_BUILDERS = {
    "candy_planet": make_candy_planet,
    "energy_crystal": make_crystal,
    "collect_star": make_star,
    "beacon": make_beacon,
    "boost_ring": make_boost_ring,
    "guide_robot": make_guide_robot,
    "pod_canopy": make_pod_canopy,
}

# ---------------------------------------------------------------- 主流程
def main():
    print("\n===== Paper2Star asset build =====")
    manifest = {"source": "Kenney Space Kit 2.0 (CC0)", "blender": bpy.app.version_string,
                "palette": "src/config/palette.json", "outputs": []}

    for group, (names, mapping, do_bevel, scale) in GROUPS.items():
        print(f"\n[group] {group} ({len(names)} models)")
        clear_scene()
        objs = []
        for i, n in enumerate(names):
            got = import_glb(n)
            if not got:
                continue
            for o in got:
                if o.type != "MESH":
                    continue
                remap(o, mapping)
                if do_bevel and len(o.data.polygons) < 800:
                    bevel_obj(o)
                # 按序在 X 轴排开，避免全部叠在原点（前端会再按名字取用）
                o.location.x += i * 3.0
                if scale != 1.0:
                    o.scale *= scale
                objs.append(o)
        if objs:
            p = os.path.join(OUT, f"{group}.glb")
            export_glb(p, objs)
            manifest["outputs"].append({"file": f"models/{group}.glb", "parts": names})

    for name, builder in DESIGN_BUILDERS.items():
        print(f"\n[design] {name}")
        clear_scene()
        try:
            builder()
            export_glb(os.path.join(OUT, "props", f"{name}.glb"))
            manifest["outputs"].append({"file": f"models/props/{name}.glb", "parts": ["designed in Blender"]})
        except Exception as e:
            print(f"  !! design {name} failed: {e}")
            traceback.print_exc()

    with open(os.path.join(ROOT, "docs", "asset-manifest.md"), "w", encoding="utf-8") as f:
        f.write("# Paper2Star 资产清单\n\n")
        f.write("来源：**Kenney Space Kit 2.0** — CC0 1.0 Universal，可商用，无需署名"
                "（署名礼貌性保留）。下载自 https://kenney.nl/assets/space-kit\n\n")
        f.write("处理：Blender 5.3.0 批处理 —— 材质重映射到 `src/config/palette.json` 三档、"
                "统一 BEVEL 圆角 + WEIGHTED_NORMAL、合批导出 GLB。\n\n")
        f.write("| 产物 | 包含 |\n|---|---|\n")
        for o in manifest["outputs"]:
            f.write(f"| `{o['file']}` | {', '.join(o['parts'])} |\n")
        f.write("\n## 其他版权\n\n")
        f.write("- Bruno Simon `folio-2025` (MIT)：仅借工程结构与分层游戏循环思想，不使用其美术资产。\n")
        f.write("- 音乐：Bruno 仓库中 Kounine 的 CC0 曲目；音阶音效为 WebAudio 程序化合成。\n")
        f.write("- 环境光：drei `Environment` + `Lightformer` 程序化生成，不依赖外部 HDRI 下载。\n")

    print("\n===== DONE =====\n")


main()
