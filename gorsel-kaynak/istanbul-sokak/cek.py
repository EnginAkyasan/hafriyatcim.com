import bpy,sys,time,os
a=sys.argv; D=os.path.dirname(os.path.abspath(__file__)); cik,en,boy,orn=a[1],int(a[2]),int(a[3]),int(a[4]); bpy.ops.wm.open_mainfile(filepath=D+'/sokak.blend'); S=bpy.context.scene
if len(a)>5: exec(a[5])
r=S.render; r.engine='CYCLES'; c=S.cycles; c.device='CPU'; c.samples=orn; c.use_adaptive_sampling=True; c.adaptive_threshold=.02; c.use_denoising=True; c.denoiser='OPENIMAGEDENOISE'; c.max_bounces=7; c.diffuse_bounces=3; c.glossy_bounces=3; c.transparent_max_bounces=12; c.volume_bounces=1; c.sample_clamp_indirect=6; c.caustics_reflective=c.caustics_refractive=False
r.resolution_x,r.resolution_y,r.resolution_percentage=en,boy,100; r.threads_mode='AUTO'; v=S.view_settings; v.view_transform='AgX'; v.look='AgX - Medium High Contrast' ; v.exposure=globals().get('POZ',.0); r.image_settings.file_format='PNG'; r.filepath=os.path.join(D,cik); t=time.time(); bpy.ops.render.render(write_still=True); print('sure',round(time.time()-t))
