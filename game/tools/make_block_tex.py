# Procedural concrete-block (CMU) wall texture: colour, normal (GL), ARM. Tile = 1.6 m x 1.6 m, 1024 px.
import numpy as np, cv2
N=1024; m=N/1.6                      # px per metre
bw,bh,mort=0.4*m,0.2*m,0.011*m
rng=np.random.default_rng(7)
y,x=np.mgrid[0:N,0:N].astype(np.float32)
row=(y//bh).astype(int); off=(row%2)*bw/2
lx=(x+off)%bw; ly=y%bh
col_id=((x+off)//bw).astype(int)%4
dx=np.minimum(lx,bw-lx); dy=np.minimum(ly,bh-ly); d=np.minimum(dx,dy)
mortar=(d<mort/2).astype(np.float32)
bevel=np.clip((d-mort/2)/(0.006*m),0,1)            # rounded block edges
def noise(s,o=4):
    acc=np.zeros((N,N),np.float32); a=1
    for i in range(o):
        g=rng.random((s*2**i,s*2**i)).astype(np.float32)
        g=np.concatenate([g,g[:, :1]],1); g=np.concatenate([g,g[:1]],0)
        acc+=a*cv2.resize(g,(N+N//(s*2**i),N+N//(s*2**i)),interpolation=cv2.INTER_CUBIC)[:N,:N]; a*=.5
    return acc/acc.max()
n1=noise(8); n2=noise(64,3); pits=(rng.random((N,N))>0.985).astype(np.float32); pits=cv2.GaussianBlur(pits,(0,0),1.2)*3
tone=0.03*np.sin(row*1.7+col_id*2.3)                 # per-block shade variation
base=0.60+0.08*(n1-.5)+0.10*(n2-.5)+tone-pits*0.08
base=base*(1-mortar)+ (0.50+0.05*n2)*mortar
c=np.clip(base,0,1)
colr=np.dstack([c*0.98,c*0.97,c*0.94])*255             # BGR, light warm grey
h=(bevel*(0.6+0.15*n2)-pits*0.12).astype(np.float32)  # height
hx=cv2.Sobel(h,cv2.CV_32F,1,0,ksize=3); hy=cv2.Sobel(h,cv2.CV_32F,0,1,ksize=3)
s=6.0; nx=-hx*s; ny=hy*s; nz=np.ones_like(nx); l=np.sqrt(nx*nx+ny*ny+nz*nz)
nor=np.dstack([nz/l,ny/l,nx/l])*127.5+127.5            # BGR order -> R=nx,G=ny(GL),B=nz
ao=1-0.35*(1-bevel)-0.2*mortar
rough=0.85+0.1*n2
arm=np.dstack([np.zeros_like(ao),rough,ao])*255        # BGR: B=metal 0,G=rough,R=ao
out='public/assets/tex/'
cv2.imwrite(out+'block_col.jpg',colr.astype(np.uint8),[cv2.IMWRITE_JPEG_QUALITY,88])
cv2.imwrite(out+'block_nor.jpg',nor.astype(np.uint8),[cv2.IMWRITE_JPEG_QUALITY,90])
cv2.imwrite(out+'block_arm.jpg',arm.astype(np.uint8),[cv2.IMWRITE_JPEG_QUALITY,88])
print('ok')
