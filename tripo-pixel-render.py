import math
import os
import sys
from pathlib import Path

import bpy
from mathutils import Vector

bold_outline = "--bold-outline-trial" in sys.argv
outline_trial = bold_outline or "--outline-trial" in sys.argv
ink_trial = outline_trial or "--ink-trial" in sys.argv
flat = ink_trial or "--flat-trial" in sys.argv
lookdev = flat or "--illustration-trial" in sys.argv
trial = "--toon-trial" in sys.argv
output = Path(__file__).resolve().parent / ("tripo-outline-trial" if outline_trial else "tripo-ink-trial" if ink_trial else "tripo-flat-trial" if flat else "tripo-illustration-trial" if lookdev else "tripo-toon-trial" if trial else "tripo-pixel-toon")
if bold_outline:
    output = output.with_name("tripo-outline-bold-trial")
output.mkdir(exist_ok=True)
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.fbx(filepath=os.environ["MODEL"])
scene = bpy.context.scene
rig = next(obj for obj in scene.objects if obj.type == "ARMATURE")
mesh = next(obj for obj in scene.objects if obj.type == "MESH")
animation = rig.animation_data_create()
animation.use_nla = False
clips = {action.name.rsplit("|", 1)[-1]: action for action in bpy.data.actions}


def use_clip(name):
    action = clips[name]
    animation.action = action
    animation.action_slot = action.slots[0]
    action.use_fake_user = True
    start, end = map(int, action.frame_range)
    count = 16 if trial else 8
    return [round(start + index * (end - start) / count) for index in range(count)]


def bounds():
    evaluated = mesh.evaluated_get(bpy.context.evaluated_depsgraph_get())
    return [evaluated.matrix_world @ Vector(vertex) for vertex in evaluated.bound_box]


scene.frame_set(use_clip("walk")[0])
base = bounds()
center = Vector([(min(p[axis] for p in base) + max(p[axis] for p in base)) / 2 for axis in range(3)])
front_angle = math.radians(float(os.getenv("MODEL_FRONT", "0")))
points = []
for name in ("walk", "run"):
    for frame in use_clip(name):
        scene.frame_set(frame)
        points.extend(bounds())

bpy.ops.object.camera_add()
camera = bpy.context.object
camera.data.type = "ORTHO"
extent = 0
for row in range(8):
    angle = front_angle + row * math.pi / 4
    rotation = Vector((-math.cos(angle), -math.sin(angle), -.37)).to_track_quat("-Z","Y")
    for point in points:
        projected = rotation.inverted() @ (point - center)
        extent = max(extent, abs(projected.x), abs(projected.y))
camera.data.ortho_scale = extent * 2.16
scene.camera = camera
scene.render.engine = "BLENDER_EEVEE"
scene.view_settings.view_transform = "Standard"
scene.view_settings.look = "None"
scene.view_settings.exposure = .15
for material in mesh.data.materials:
    if not material or not material.use_nodes:
        continue
    nodes = material.node_tree.nodes
    links = material.node_tree.links
    surface = next(node for node in nodes if node.type == "OUTPUT_MATERIAL")
    principled = next(node for node in nodes if node.type == "BSDF_PRINCIPLED")
    base_color = principled.inputs["Base Color"]
    toon = nodes.new("ShaderNodeBsdfDiffuse")
    toon.inputs["Color"].default_value = (1, 1, 1, 1)
    lighting = nodes.new("ShaderNodeShaderToRGB")
    links.new(toon.outputs[0], lighting.inputs[0])
    bands = nodes.new("ShaderNodeValToRGB")
    bands.color_ramp.interpolation = "CONSTANT"
    levels = ((0, .47), (.42, .74), (.72, 1.0)) if trial else ((0, .66), (.26, .83), (.58, 1.0))
    for index, (position, value) in enumerate(levels):
        entry = bands.color_ramp.elements[index] if index < 2 else bands.color_ramp.elements.new(position)
        entry.position = position
        entry.color = (value, value, value, 1)
    links.new(lighting.outputs["Color"], bands.inputs[0])
    multiply = nodes.new("ShaderNodeMixRGB")
    multiply.blend_type = "MULTIPLY"
    multiply.inputs[0].default_value = 1
    multiply.inputs[1].default_value = base_color.default_value
    if base_color.is_linked:
        links.new(base_color.links[0].from_socket, multiply.inputs[1])
        if lookdev and base_color.links[0].from_node.type == "TEX_IMAGE":
            base_color.links[0].from_node.interpolation = "Closest"
    links.new(bands.outputs["Color"], multiply.inputs[2])
    emission = nodes.new("ShaderNodeEmission")
    if flat:
        separate_hsv = nodes.new("ShaderNodeSeparateColor")
        separate_hsv.mode = "HSV"
        combine_hsv = nodes.new("ShaderNodeCombineColor")
        combine_hsv.mode = "HSV"
        if base_color.is_linked:
            links.new(base_color.links[0].from_socket, separate_hsv.inputs[0])
        else:
            separate_hsv.inputs[0].default_value = base_color.default_value
        for index in (0, 1):
            links.new(separate_hsv.outputs[index], combine_hsv.inputs[index])
        bands_value = nodes.new("ShaderNodeValToRGB")
        ramp = bands_value.color_ramp
        ramp.interpolation = "CONSTANT"
        palette = ((0, .014), (.044, .063), (.13, .18), (.30, .37), (.55, .62), (.76, .86)) if ink_trial else ((0, .009), (.025, .039), (.075, .105), (.16, .2), (.28, .33), (.44, .49), (.63, .68), (.82, .87))
        for index, (threshold, value) in enumerate(palette):
            entry = ramp.elements[index] if index < 2 else ramp.elements.new(threshold)
            entry.position = threshold
            entry.color = (value, value, value, 1)
        links.new(separate_hsv.outputs[2], bands_value.inputs[0])
        links.new(bands_value.outputs[0], combine_hsv.inputs[2])
        links.new(combine_hsv.outputs[0], emission.inputs["Color"])
    elif lookdev:
        geometry = nodes.new("ShaderNodeNewGeometry")
        separate = nodes.new("ShaderNodeSeparateXYZ")
        links.new(geometry.outputs["Position"], separate.inputs[0])
        height = nodes.new("ShaderNodeMapRange")
        height.inputs["From Min"].default_value = center.z
        height.inputs["From Max"].default_value = center.z + .20
        height.inputs["To Min"].default_value = .36
        height.inputs["To Max"].default_value = .08
        links.new(separate.outputs["Z"], height.inputs["Value"])
        blend = nodes.new("ShaderNodeMixRGB")
        links.new(height.outputs[0], blend.inputs[0])
        if base_color.is_linked:
            links.new(base_color.links[0].from_socket, blend.inputs[1])
        else:
            blend.inputs[1].default_value = base_color.default_value
        links.new(multiply.outputs[0], blend.inputs[2])
        links.new(blend.outputs[0], emission.inputs["Color"])
    else:
        links.new(multiply.outputs[0], emission.inputs["Color"])
    links.new(emission.outputs[0], surface.inputs["Surface"])

lights = []
for name, energy, offset in (("Warm key", 600 if trial else 430, (-1.8, 2.6, 4)), ("Fill", 55 if trial else 150, (2, 2, 1.5))):
    data = bpy.data.lights.new(name, "AREA")
    data.energy = energy
    data.size = 1 if trial else 2.5
    light = bpy.data.objects.new(name, data)
    scene.collection.objects.link(light)
    lights.append((light, Vector(offset)))


def aim_lights():
    for light, offset in lights:
        light.location = center + camera.rotation_euler.to_matrix() @ offset
        light.rotation_euler = (center - light.location).to_track_quat("-Z", "Y").to_euler()


scene.render.film_transparent = True
scene.render.resolution_x = scene.render.resolution_y = 288
scene.render.resolution_percentage = 100
scene.render.image_settings.color_mode = "RGBA"
scene.render.image_settings.file_format = "PNG"
if lookdev:
    angle = front_angle if outline_trial else front_angle + math.pi / 4
    camera.location = center + Vector((math.cos(angle), math.sin(angle), .14)) * 4
    camera.rotation_euler = (center - camera.location).to_track_quat("-Z", "Y").to_euler()
    scene.frame_set(use_clip("walk")[0])
    inverse = camera.rotation_euler.to_matrix().inverted()
    projected = [inverse @ (point - center) for point in bounds()]
    camera.data.ortho_scale = 2.34 * max(max(abs(point.x), abs(point.y)) for point in projected)
    scene.render.resolution_x = scene.render.resolution_y = 768
    aim_lights()
    if outline_trial:
        scene.render.filepath = str(output / "front-clean.png")
        bpy.ops.render.render(write_still=True)
    if ink_trial:
        scene.render.use_freestyle = True
        settings = bpy.context.view_layer.freestyle_settings
        line_set = settings.linesets[0] if len(settings.linesets) else settings.linesets.new("Internal creases")
        for edge_type in ("silhouette", "border", "contour", "external_contour", "material_boundary", "edge_mark", "ridge_valley", "suggestive_contour"):
            setattr(line_set, "select_" + edge_type, False)
        line_set.select_crease = True
        settings.crease_angle = math.radians(105)
        if line_set.linestyle is None:
            line_set.linestyle = bpy.data.linestyles.new("Muted internal strokes")
        line_set.linestyle.color = (.19, .048, .055)
        line_set.linestyle.alpha = .65
        line_set.linestyle.thickness = 1.6 if bold_outline else 1.2
        if outline_trial:
            outer = settings.linesets.new("Fine exterior")
            outer.select_silhouette = False
            outer.select_border = False
            outer.select_crease = False
            outer.select_external_contour = True
            outer.linestyle = bpy.data.linestyles.new("Warm charcoal")
            outer.linestyle.color = (.07, .021, .026)
            outer.linestyle.thickness = 4.4 if bold_outline else 3.4
    scene.render.filepath = str(output / ("front-lined.png" if outline_trial else "front-left.png"))
    bpy.ops.render.render(write_still=True)
    bpy.ops.file.pack_all()
    bpy.ops.wm.save_as_mainfile(filepath=str(output / "illustration-trial.blend"))
    sys.exit(0)

directions = ("front", "front_left", "left", "back_left", "back", "back_right", "right", "front_right")
for name in (("walk",) if trial else ("walk", "run")):
    frames = use_clip(name)
    directory = output / name
    directory.mkdir(exist_ok=True)
    for row, direction in enumerate(directions):
        if trial and direction != "front_left":
            continue
        angle = front_angle + row * math.pi / 4
        camera.location = center + Vector((math.cos(angle), math.sin(angle), .37)) * 4
        camera.rotation_euler = (center - camera.location).to_track_quat("-Z", "Y").to_euler()
        aim_lights()
        for column, frame in enumerate(frames, 1):
            scene.frame_set(frame)
            scene.render.filepath = str(directory / f"{direction}-{column:02}.png")
            bpy.ops.render.render(write_still=True)

scene.frame_set(use_clip("walk")[0])
camera.location = center + Vector((math.cos(front_angle), math.sin(front_angle), .37)) * 4
camera.rotation_euler = (center - camera.location).to_track_quat("-Z", "Y").to_euler()
aim_lights()
bpy.ops.file.pack_all()
bpy.ops.wm.save_as_mainfile(filepath=str(output / "tripo-animation.blend"))
