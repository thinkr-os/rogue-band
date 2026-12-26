"""Contact sheet of pictures or of frames of a video. python test/drums-sim-sheet.py out.jpg cols width files...   |   out.jpg cols width video.mp4@1.0,1.1,..."""
import sys, cv2, numpy as np
out, cols, w = sys.argv[1], int(sys.argv[2]), int(sys.argv[3]); I = []
for f in sys.argv[4:]:
    if '@' in f:
        f, ts = f.split('@'); v = cv2.VideoCapture(f); fps = v.get(cv2.CAP_PROP_FPS); want = [int(round(float(t) * fps)) for t in ts.split(',')]; i = 0
        while len(want) and i <= max(want):
            ok, im = v.read()
            if not ok: break
            if i in want: I.append(im)
            i += 1
    else: I.append(cv2.imread(f))
I = [cv2.resize(i, (w, int(w * i.shape[0] / i.shape[1])), interpolation=cv2.INTER_AREA) for i in I if i is not None]; h = max(i.shape[0] for i in I); I = [cv2.copyMakeBorder(i, 0, h - i.shape[0], 0, 0, cv2.BORDER_CONSTANT) for i in I]
while len(I) % cols: I.append(np.zeros_like(I[0]))
cv2.imwrite(out, np.concatenate([np.concatenate(I[i:i + cols], 1) for i in range(0, len(I), cols)], 0), [cv2.IMWRITE_JPEG_QUALITY, 88])
