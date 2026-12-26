"""python mix.py <teacher.pt> <student.pt> <share of the student> <out.pt> : the weighted average of two networks, the second trained on from the first.
Better than either: the student hears real recordings best, the teacher the rarer drums. Thresholds are measured again on the synthetic held-out clips."""
import os, sys, torch
import train
from kits import OUT
from model import Ears, load
if __name__ == '__main__':
    torch.cuda.set_per_process_memory_fraction(.24); a, b, w = load(sys.argv[1], 'cuda'), load(sys.argv[2], 'cuda'), float(sys.argv[3])
    m = Ears(**b['cfg']).cuda(); sd = {k: a['m'][k] * (1 - w) + v * w if v.is_floating_point() else v for k, v in b['m'].items()}; m.load_state_dict(sd)
    res = train.test(m, [os.path.join(OUT, 'shards', f'test-{i}.npz') for i in (1, 2)]); os.makedirs(os.path.dirname(os.path.abspath(sys.argv[4])), exist_ok=True); torch.save({**b, 'm': sd, 'res': res}, sys.argv[4])
