"""Export the open Block B scene from a background Blender session."""
from pathlib import Path

import bpy

if not bpy.app.background:
    raise RuntimeError("Run this export in background mode so your editing session stays intact.")

scene = bpy.context.scene
source = Path(bpy.data.filepath)
if not source.is_file():
    raise RuntimeError("Open the saved Block B scene before exporting.")

destination = Path(__file__).resolve().parents[2] / "public/game/architecture/block-b.glb"
destination.parent.mkdir(parents=True, exist_ok=True)
bpy.ops.object.select_all(action="DESELECT")
parts = [obj for obj in scene.objects if obj.type in {"MESH", "CURVE", "FONT"} and not obj.hide_render]
for obj in parts:
    obj.select_set(True)

bpy.context.view_layer.objects.active = parts[0]
bpy.ops.object.convert(target="MESH")
# Joined geometry exports one primitive per material. Cameras and studio lights stay in the source.
bpy.ops.object.join()
bpy.context.object.name = "Block B entrance"
bpy.ops.export_scene.gltf(
    filepath=str(destination),
    export_format="GLB",
    export_yup=True,
    use_selection=True,
    export_lights=False,
    export_cameras=False,
    export_animations=False,
)
