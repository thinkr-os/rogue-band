"""The player's game comes first, also in its menu, where it takes songs apart. While it is open (its Chrome profile then holds a lock file) everything here stands still; it goes on by itself when the game is closed.
wait(save) is called between small pieces of work, at most a few seconds apart. save: called once before standing still. RB_LOCK: another file to watch, for the test."""
import os, time
LOCK = os.environ.get('RB_LOCK') or os.path.join(os.environ.get('LOCALAPPDATA', ''), 'RogueBand', 'chrome', 'lockfile'); _next = 0.


def playing(): return os.path.exists(LOCK)


def wait(save=None):
    global _next
    if time.monotonic() < _next: return 0.
    if playing():
        if save: save()
        t = time.time(); print(time.strftime('%H:%M:%S'), 'the game is open: standing still', flush=True)
        while playing(): time.sleep(3)
        print(time.strftime('%H:%M:%S'), 'the game is closed: going on', flush=True); _next = 0.; return time.time() - t
    _next = time.monotonic() + 1; return 0.
