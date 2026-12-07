"""Original synthesized guqin-style background loop. No external audio licensing dependency.

Karplus-Strong plucked strings on the D pentatonic scale (宫商角徵羽), a soft low drone
and a sparse wood-block pulse. Two loops are rendered and the second is kept so the echo
tail wraps around and the loop is seamless.

  python3 tools/generate-bgm.py            # writes assets/resources/audio/bgm.mp3 (needs ffmpeg)
"""
from pathlib import Path
import math, random, struct, subprocess, tempfile, wave

RATE = 22050
BPM = 76
BEAT = 60 / BPM
BARS = 8
LOOP = BARS * 4 * BEAT  # seconds
rng = random.Random(23)

# D pentatonic: D E F# A B, MIDI numbers over two octaves.
SCALE = [62, 64, 66, 69, 71, 74, 76, 78, 81, 83]
def hz(m): return 440 * 2 ** ((m - 69) / 12)

def pluck(freq, dur, bright=0.5, gain=1.0):
    n = max(2, int(RATE / freq))
    buf = [rng.uniform(-1, 1) for _ in range(n)]
    # Soften the excitation for a warmer, guqin-like attack.
    for _ in range(2):
        buf = [(buf[i] + buf[i - 1]) / 2 for i in range(n)]
    out = []
    decay = 0.996 - (1 - bright) * 0.004
    for i in range(int(RATE * dur)):
        v = buf[i % n]
        nxt = buf[(i + 1) % n]
        buf[i % n] = decay * (bright * v + (1 - bright) * (v + nxt) / 2)
        out.append(v * gain)
    return out

def phrase():
    notes, idx, t = [], rng.randrange(3, 6), 0.0
    while t < 4 * 4 * BEAT - 1e-6:  # four bars
        length = rng.choice([1, 1, 1, 2, 0.5, 0.5]) * BEAT
        length = min(length, 16 * BEAT - t)
        if rng.random() > 0.18:  # leave breathing rests
            notes.append((t, SCALE[idx], length))
        idx = max(0, min(len(SCALE) - 1, idx + rng.choice([-2, -1, -1, 1, 1, 2, 0])))
        t += length
    return notes

a, b = phrase(), phrase()
melody = [(t, m, d) for t, m, d in a] + [(t + 16 * BEAT, m, d) for t, m, d in b]

total = int(RATE * LOOP * 2)
mix = [0.0] * total
def add(start, samples):
    s = int(start * RATE)
    for i, v in enumerate(samples):
        mix[(s + i) % total] += v

for rep in range(2):
    base = rep * LOOP
    for t, m, d in melody:
        add(base + t, pluck(hz(m), d + 1.6, bright=0.55, gain=0.32))
    for bar in range(BARS):
        root = [50, 45, 47, 45][bar % 4]  # D2 A1 B1 A1 drone roots
        add(base + bar * 4 * BEAT, pluck(hz(root), 4 * BEAT + 1.5, bright=0.25, gain=0.30))
        add(base + bar * 4 * BEAT + 2 * BEAT, pluck(hz(root + 7), 2 * BEAT + 1.0, bright=0.25, gain=0.16))
        for beat in (0, 2.5, 3):
            blip = [math.sin(2 * math.pi * 820 * i / RATE) * math.exp(-i / RATE * 60) * 0.10 for i in range(int(RATE * 0.08))]
            add(base + (bar * 4 + beat) * BEAT, blip)

# Simple echo (wraps around the doubled buffer).
delay = int(RATE * BEAT * 0.75)
for i in range(total):
    mix[i] += mix[(i - delay) % total] * 0.28

loop = mix[int(RATE * LOOP):]
peak = max(abs(v) for v in loop) or 1
loop = [v / peak * 0.8 for v in loop]

out = Path("assets/resources/audio/bgm.mp3")
with tempfile.TemporaryDirectory() as tmp:
    wav = Path(tmp) / "bgm.wav"
    with wave.open(str(wav), "wb") as w:
        w.setnchannels(1); w.setsampwidth(2); w.setframerate(RATE)
        w.writeframes(b"".join(struct.pack("<h", int(v * 32767)) for v in loop))
    subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", str(wav), "-ac", "1", "-ar", str(RATE),
                    "-b:a", "48k", str(out)], check=True)
print(f"{out}: {out.stat().st_size} bytes, {LOOP:.1f}s loop")
