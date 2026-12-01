"""Create the minimal Cocos 3.8 UI scene without editor-only identifiers."""
import json,uuid,pathlib
root=pathlib.Path(__file__).resolve().parents[1]
script_uuid='51b38268-a22c-4968-9e97-d74eb4f1bd2a'
chars='ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'
u=script_uuid.replace('-','');compressed=u[:5]
for i in range(5,32,3):
 n=int(u[i:i+3],16);compressed+=chars[n>>6]+chars[n&63]
ref=lambda i:{'__id__':i}
vec=lambda x=0,y=0,z=0:{'__type__':'cc.Vec3','x':x,'y':y,'z':z}
def node(name,parent,children,components,z=0):
 return {'__type__':'cc.Node','_name':name,'_objFlags':0,'_parent':ref(parent),'_children':[ref(i) for i in children],'_active':True,'_components':[ref(i) for i in components],'_prefab':None,'_lpos':vec(0,0,z),'_lrot':{'__type__':'cc.Quat','x':0,'y':0,'z':0,'w':1},'_lscale':vec(1,1,1),'_layer':33554432,'_euler':vec(),'_id':str(uuid.uuid4())}
def comp(t,n,**kw):return {'__type__':t,'_name':'','_objFlags':0,'node':ref(n),'_enabled':True,'__prefab':None,'_id':str(uuid.uuid4()),**kw}
a=[{'__type__':'cc.SceneAsset','_name':'Main','_objFlags':0,'_native':'','scene':ref(1)},
{'__type__':'cc.Scene','_name':'Main','_objFlags':0,'_parent':None,'_children':[ref(2)],'_active':True,'_components':[],'_prefab':None,'autoReleaseAssets':False,'_id':'72b9bbe0-c3c0-4458-99d1-d13c73f8ee11'},
node('Canvas',1,[6],[3,4,5]),
comp('cc.UITransform',2,_contentSize={'__type__':'cc.Size','width':420,'height':760},_anchorPoint={'__type__':'cc.Vec2','x':.5,'y':.5}),
comp('cc.Canvas',2,_cameraComponent=ref(7),_alignCanvasWithScreen=True),
comp(compressed,2),node('Camera',2,[],[7],1000),
comp('cc.Camera',6,_projection=0,_priority=1,_fov=45,_fovAxis=0,_orthoHeight=380,_near=0,_far=2000,_color={'__type__':'cc.Color','r':8,'g':25,'b':30,'a':255},_depth=1,_stencil=0,_clearFlags=7,_rect={'__type__':'cc.Rect','x':0,'y':0,'width':1,'height':1},_visibility=33554432,_targetTexture=None)]
(root/'assets/scenes').mkdir(exist_ok=True)
(root/'assets/scenes/Main.scene').write_text(json.dumps(a,ensure_ascii=False,indent=2))
(root/'assets/scenes/Main.scene.meta').write_text(json.dumps({'ver':'1.1.50','importer':'scene','imported':True,'uuid':'72b9bbe0-c3c0-4458-99d1-d13c73f8ee11','files':['.json'],'subMetas':{},'userData':{}},indent=2))
(root/'assets/scripts/BladeGame.ts.meta').write_text(json.dumps({'ver':'4.0.24','importer':'typescript','imported':True,'uuid':script_uuid,'files':[],'subMetas':{},'userData':{}},indent=2))
