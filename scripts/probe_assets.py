"""探查 Kenney GLB 的材质/几何结构，输出 JSON 供批处理脚本参考。"""
import bpy, json, os, sys, glob

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
GLB_DIR = os.path.join(ROOT, "asset-source", "kenney-space-kit", "Models", "GLTF format")

names = ["craft_speederA", "monorail_trackStraight", "terrain_roadStraight",
         "platform_large", "rock_crystals", "hangar_roundA", "alien",
         "satelliteDish", "rocket_baseA"]

out = {}
for n in names:
    p = os.path.join(GLB_DIR, n + ".glb")
    if not os.path.exists(p):
        out[n] = {"error": "missing"}
        continue
    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.object.delete(use_global=False)
    bpy.ops.import_scene.gltf(filepath=p)
    meshes = [o for o in bpy.context.scene.objects if o.type == "MESH"]
    info = {"objects": len(meshes), "materials": [], "total_verts": 0, "bbox": None}
    mins = [1e9] * 3
    maxs = [-1e9] * 3
    for o in meshes:
        info["total_verts"] += len(o.data.vertices)
        for m in o.data.materials:
            if not m:
                continue
            d = {"name": m.name}
            if m.use_nodes:
                bs = m.node_tree.nodes.get("Principled BSDF")
                if bs:
                    d["base_color"] = [round(float(x), 3) for x in bs.inputs["Base Color"].default_value]
                    d["roughness"] = round(float(bs.inputs["Roughness"].default_value), 3)
                    d["metallic"] = round(float(bs.inputs["Metallic"].default_value), 3)
                d["node_count"] = len(m.node_tree.nodes)
                d["has_image"] = any(nd.type == "TEX_IMAGE" for nd in m.node_tree.nodes)
            info["materials"].append(d)
        for c in o.bound_box:
            wc = o.matrix_world @ __import__("mathutils").Vector(c)
            for i in range(3):
                mins[i] = min(mins[i], wc[i]); maxs[i] = max(maxs[i], wc[i])
    info["bbox"] = {"min": [round(x, 3) for x in mins], "max": [round(x, 3) for x in maxs],
                    "size": [round(maxs[i] - mins[i], 3) for i in range(3)]}
    out[n] = info

res = os.path.join(ROOT, "docs", "asset-probe.json")
with open(res, "w", encoding="utf-8") as f:
    json.dump(out, f, ensure_ascii=False, indent=2)
print("===== ASSET PROBE =====")
for k, v in out.items():
    print(k, "->", json.dumps(v, ensure_ascii=False)[:400])
print("saved:", res)
