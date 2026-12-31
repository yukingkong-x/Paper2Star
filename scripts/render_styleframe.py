"""
Paper2Star 风格样张渲染 (Cycles CPU, headless 安全)
====================================================
把统一化后的 GLB 摆成一个定帧画面，输出 docs/styleframe.png。
这是「视觉宪法」的可视化提案：深靛蓝底 + 奶油白豆荚飞船 + 粉色糖果星球 + 青蓝信标。
"""
import bpy
import os
import math
import json
from mathutils import Vector

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
MODELS = os.path.join(ROOT, "public", "assets", "models")
OUT = os.path.join(ROOT, "docs", "styleframe.png")
PAL = json.load(open(os.path.join(ROOT, "src", "config", "palette.json"), encoding="utf-8"))


def hx(h):
    h = h.lstrip("#")
    return tuple(int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)) + (1.0,)


def load(path, loc=(0, 0, 0), rot=(0, 0, 0), scale=1.0):
    if not os.path.exists(path):
        print("missing", path)
        return []
    before = set(bpy.context.scene.objects)
    bpy.ops.import_scene.gltf(filepath=path)
    got = [o for o in bpy.context.scene.objects if o not in before]
    for o in got:
        o.location = Vector(loc) + (o.location - Vector((0, 0, 0)))
        o.rotation_euler = Vector(rot)
        o.scale *= scale
    return got


def area(name, loc, energy, color, size=5.0, target=(0, 0, 0)):
    bpy.ops.object.light_add(type="AREA", location=loc)
    l = bpy.context.object
    l.name = name
    l.data.energy = energy
    l.data.color = color[:3]
    l.data.shape = "DISK"
    l.data.size = size
    direction = Vector(target) - Vector(loc)
    l.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()
    return l


def main():
    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.object.delete(use_global=False)

    scene = bpy.context.scene
    # ---- 世界：深靛蓝 + 轻微渐变（用 World 节点做纵向渐变） ----
    scene.world.use_nodes = True
    wn = scene.world.node_tree
    wn.nodes.clear()
    # 渐变环境：上亮下暗，给半金属件提供可反射的内容。
    # 纯色深蓝 world 会让 metallic>0 的材质反射成黑色 —— 这正是游戏里
    # 必须挂 <Environment> / Lightformer 的原因，样张要如实反映这一点。
    tc = wn.nodes.new("ShaderNodeTexCoord")
    sep = wn.nodes.new("ShaderNodeSeparateXYZ")
    ramp = wn.nodes.new("ShaderNodeValToRGB")
    ramp.color_ramp.elements[0].position = 0.15
    ramp.color_ramp.elements[0].color = hx(PAL["background"]["deepSpace"])
    ramp.color_ramp.elements[1].position = 0.85
    ramp.color_ramp.elements[1].color = hx("#8FA8D8")
    bg = wn.nodes.new("ShaderNodeBackground")
    bg.inputs["Strength"].default_value = 0.85
    out = wn.nodes.new("ShaderNodeOutputWorld")
    wn.links.new(tc.outputs["Generated"], sep.inputs["Vector"])
    wn.links.new(sep.outputs["Z"], ramp.inputs["Fac"])
    wn.links.new(ramp.outputs["Color"], bg.inputs["Color"])
    wn.links.new(bg.outputs["Background"], out.inputs["Surface"])

    # ---- 摆放 ----
    # 实心圆盘站台（样张用实体平台，避免合批件里的镂空黑洞）
    bpy.ops.mesh.primitive_cylinder_add(vertices=48, radius=3.1, depth=0.42, location=(-0.3, 0.6, -0.55))
    deck = bpy.context.object
    deck.name = "StyleDeck"
    mat = bpy.data.materials.new("StyleDeckMat")
    mat.use_nodes = True
    mat.node_tree.nodes.get("Principled BSDF").inputs["Base Color"].default_value = hx(PAL["toyColors"]["cream"]["hex"])
    mat.node_tree.nodes.get("Principled BSDF").inputs["Roughness"].default_value = 0.82
    deck.data.materials.append(mat)
    b = deck.modifiers.new("Bevel", "BEVEL")
    b.width = 0.12
    b.segments = 3
    bpy.context.view_layer.objects.active = deck
    bpy.ops.object.modifier_apply(modifier=b.name)
    # 糖果星球（右后）
    load(os.path.join(MODELS, "props", "candy_planet.glb"), loc=(4.3, 5.2, 1.5), scale=1.15)
    # 豆荚飞船（前景主角）+ 泡泡舱叠合
    load(os.path.join(MODELS, "ship.glb"), loc=(-1.9, -3.4, 0.42), rot=(0, 0, math.radians(-18)), scale=1.45)
    load(os.path.join(MODELS, "props", "pod_canopy.glb"), loc=(-1.9, -3.4, 1.02), scale=0.62)
    # 信标（远处只给方向）
    load(os.path.join(MODELS, "props", "beacon.glb"), loc=(2.6, 7.0, 0.0), scale=0.8)
    # 能量水晶 + 收集星星 + 加速环 + 路标机器人（道具密度）
    load(os.path.join(MODELS, "props", "energy_crystal.glb"), loc=(2.0, 1.2, 0.5), scale=1.2)
    load(os.path.join(MODELS, "props", "collect_star.glb"), loc=(-3.6, 2.4, 1.3), rot=(0.3, 0, 0.4), scale=1.0)
    load(os.path.join(MODELS, "props", "collect_star.glb"), loc=(-3.0, 3.0, 1.9), rot=(0.2, 0, -0.3), scale=0.7)
    load(os.path.join(MODELS, "props", "boost_ring.glb"), loc=(1.0, 3.6, 0.6), rot=(math.radians(90), 0, 0.3), scale=0.9)
    load(os.path.join(MODELS, "props", "guide_robot.glb"), loc=(3.4, -2.0, 0.0), rot=(0, 0, math.radians(-14)), scale=1.1)
    # 陨石道具，三三两两成组
    load(os.path.join(MODELS, "props.glb"), loc=(-5.0, 1.0, -0.4), scale=0.8)
    load(os.path.join(MODELS, "props.glb"), loc=(5.6, -1.0, -0.5), scale=0.6)

    # ---- 灯光：冷主光 + 暖补光 + 粉色轮廓光 ----
    area("KeyCool", (-4, -5, 9), 1400, hx("#BFD8FF"), size=8, target=(0, 0, 0))
    area("FillWarm", (6, -2, 6), 900, hx("#FFD9B0"), size=7, target=(0, 1, 0))
    area("RimPink", (2, 8, 5), 1100, hx("#FF8FA3"), size=6, target=(1, 2, 1))
    area("TopSoft", (0, 0, 12), 500, hx("#C9D6E8"), size=10, target=(0, 0, 0))

    # ---- 相机 ----
    bpy.ops.object.camera_add(location=(8.5, -13.5, 7.2))
    cam = bpy.context.object
    cam.rotation_euler = (Vector((0.3, 1.2, 0.6)) - cam.location).to_track_quat("-Z", "Y").to_euler()
    cam.data.lens = 42
    scene.camera = cam

    # ---- 渲染：Cycles CPU（5.3 Vulkan headless 下 EEVEE 不稳） ----
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.cycles.samples = 48
    scene.cycles.use_denoising = True
    scene.render.resolution_x = 1280
    scene.render.resolution_y = 720
    scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = "PNG"
    scene.render.filepath = OUT
    scene.view_settings.view_transform = "AgX"
    scene.render.film_transparent = False

    bpy.ops.render.render(write_still=True)
    print("STYLEFRAME ->", OUT, os.path.getsize(OUT), "bytes")


main()
