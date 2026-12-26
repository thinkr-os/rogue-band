import sys
from PIL import Image
pre,cols,w=sys.argv[1],int(sys.argv[2]),int(sys.argv[3]); n=sys.argv[4:]; ims=[Image.open(f'test/out/{pre}-{x}.png').convert('RGB') for x in n]; h=round(w*ims[0].height/ims[0].width)
W=Image.new('RGB',(w*cols,h*((len(n)+cols-1)//cols)))
for i,im in enumerate(ims): W.paste(im.resize((w,h),Image.LANCZOS),((i%cols)*w,(i//cols)*h))
W.save(f'test/out/{pre}.png')
