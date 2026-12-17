"""Prepare raw CC0 downloads for the web game: resize, pack, and wrap binaries as base64 .txt
(the artifact host serves text, not .glb/.hdr; GitHub Pages serves both)."""
import cv2, numpy as np, os, base64, shutil, subprocess, glob
SRC = '/mnt/user-data/uploads/Facilities project/game assets'
OUT = '/home/claude/fl01-factory-game/game/public/assets'
def b64(path, dst):
    open(dst, 'w').write(base64.b64encode(open(path, 'rb').read()).decode())
# --- sky: 1K HDR for lighting (PMREM), 2K JPG for the visible background
for name in ['hausdorf_clear_sky', 'abandoned_workshop']:
    hdr = cv2.imread(f'{SRC}/polyhaven/hdri/{name}_2k.hdr', cv2.IMREAD_ANYDEPTH | cv2.IMREAD_COLOR)
    small = cv2.resize(hdr, (1024, 512), interpolation=cv2.INTER_AREA)
    tmp = f'/tmp/{name}_1k.hdr'; cv2.imwrite(tmp, small); b64(tmp, f'{OUT}/env/{name}_1k.hdr.txt')
    if name == 'hausdorf_clear_sky':
        ldr = hdr * 1.0; ldr = ldr / (1 + ldr)            # Reinhard
        ldr = np.clip(np.power(ldr, 1 / 2.2) * 255 * 1.08, 0, 255).astype(np.uint8)
        cv2.imwrite(f'{OUT}/env/{name}_bg.jpg', ldr, [cv2.IMWRITE_JPEG_QUALITY, 86])
# --- textures: color/normal/arm (AO, roughness, metalness packed) as JPG
TEX = {  # game name: (source folder, file stem pattern)
  'floor_painted': 'polyhaven/textures/concrete_floor_painted/concrete_floor_painted', 'floor_stores': 'polyhaven/textures/concrete_floor_02/concrete_floor_02',
  'floor_antislip': 'polyhaven/textures/anti_slip_concrete/anti_slip_concrete', 'asphalt': 'polyhaven/textures/asphalt_02/asphalt_02',
  'pavers': 'polyhaven/textures/concrete_pavers/concrete_pavers', 'corrugated': 'polyhaven/textures/corrugated_iron_02/corrugated_iron_02',
  'wall': 'polyhaven/textures/factory_wall/factory_wall', 'shutter': 'polyhaven/textures/painted_metal_shutter/painted_metal_shutter',
  'steel': 'polyhaven/textures/metal_plate/metal_plate', 'bluesteel': 'polyhaven/textures/blue_metal_plate/blue_metal_plate'}
for k, stem in TEX.items():
    for src, dst in [('Diffuse', 'col'), ('nor_gl', 'nor'), ('arm', 'arm')]:
        shutil.copy(f'{SRC}/{stem}_{src}_1k.jpg', f'{OUT}/tex/{k}_{dst}.jpg')
ACG = {'cardboard': 'Cardboard002', 'grass': 'Grass005', 'paint_metal': 'Metal027', 'paint_metal2': 'Metal029', 'wood': 'Planks040', 'plastic': 'Plastic010', 'plastic2': 'Plastic013A'}
for k, a in ACG.items():
    d = f'{SRC}/ambientcg/{a}/{a}_1K-JPG'
    shutil.copy(f'{d}_Color.jpg', f'{OUT}/tex/{k}_col.jpg'); shutil.copy(f'{d}_NormalGL.jpg', f'{OUT}/tex/{k}_nor.jpg')
    r = f'{d}_Roughness.jpg'
    if os.path.exists(r):  # pack roughness into the G channel of an ARM map (R=AO 1, G=rough, B=metal)
        rough = cv2.imread(r, cv2.IMREAD_GRAYSCALE); metal = np.full_like(rough, 255 if a.startswith('Metal') else 0)
        cv2.imwrite(f'{OUT}/tex/{k}_arm.jpg', cv2.merge([metal, rough, np.full_like(rough, 255)]), [cv2.IMWRITE_JPEG_QUALITY, 90])
# shrink 1K textures that are huge on disk
for f in glob.glob(f'{OUT}/tex/*.jpg'):
    im = cv2.imread(f); cv2.imwrite(f, im, [cv2.IMWRITE_JPEG_QUALITY, 82])
# --- props: Poly Haven glTF -> one GLB each, meshopt + webp-free (keep jpg)
for m in ['Barrel_01', 'Shelf_01', 'Drill_01', 'adjustable_wrench', 'bench_vice_01', 'SchoolChair_01']:
    g = f'{SRC}/polyhaven/models/{m}/{m}_1k.gltf'; tmp = f'/tmp/{m}.glb'
    subprocess.run(['gltf-transform', 'copy', g, tmp], check=True, capture_output=True)
    subprocess.run(['gltf-transform', 'meshopt', tmp, tmp], check=True, capture_output=True)
    b64(tmp, f'{OUT}/models/{m}.glb.txt')
# --- Revit factory + rigged worker
b64('/home/claude/rvt/factory.opt.glb', f'{OUT}/models/factory.glb.txt')
subprocess.run(['gltf-transform', 'meshopt', '/home/claude/dl/Xbot.glb', '/tmp/worker.glb'], check=True, capture_output=True)
b64('/tmp/worker.glb', f'{OUT}/models/worker.glb.txt')
shutil.copy(f'{SRC}/CREDITS.txt', f'{OUT}/CREDITS.txt')
print('done')
