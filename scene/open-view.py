"""Shows the scene through its camera, lit, as soon as Blender opens."""
import bpy
def look():
    for w in bpy.context.window_manager.windows:
        for a in w.screen.areas:
            if a.type == 'VIEW_3D':
                s = a.spaces.active
                s.shading.type = 'RENDERED'
                s.overlay.show_overlays = False
                s.region_3d.view_perspective = 'CAMERA'
bpy.app.timers.register(look, first_interval=1)
