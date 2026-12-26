"""Makes the Ambient app's sound loops from synthesized noise (no recordings needed).
Each loop is 40 s, mono, 22.05 kHz WAV, and loops seamlessly (the end is crossfaded into the start).
Usage: python3 -I tools/ambient_gen.py <output folder>
"""
import math, os, random, struct, sys, wave

SR = 22050
LEN = 40            # seconds per loop
XF = 3              # crossfade seconds
N = SR * (LEN + XF)


def white(rng):
    return [rng.uniform(-1, 1) for _ in range(N)]


def lowpass(x, cutoff):
    a = 1 - math.exp(-2 * math.pi * cutoff / SR)
    y, s = [0.0] * len(x), 0.0
    for i, v in enumerate(x):
        s += a * (v - s)
        y[i] = s
    return y


def highpass(x, cutoff):
    lp = lowpass(x, cutoff)
    return [a - b for a, b in zip(x, lp)]


def brown(rng, leak=0.995):
    y, s = [0.0] * N, 0.0
    for i in range(N):
        s = s * leak + rng.uniform(-1, 1) * 0.1
        y[i] = s
    return y


def normalize(x, peak=0.6):
    m = max(abs(v) for v in x) or 1
    return [v * peak / m for v in x]


def smooth_env(rng, period, depth, floor):
    """Slowly varying 0..1 envelope made of random control points every `period` seconds (cosine-interpolated)."""
    pts = [rng.uniform(floor, 1) for _ in range(int(N / SR / period) + 3)]
    out = [0.0] * N
    for i in range(N):
        t = i / SR / period
        k = int(t)
        f = (1 - math.cos(math.pi * (t - k))) / 2
        v = pts[k] * (1 - f) + pts[k + 1] * f
        out[i] = 1 - depth + depth * v
    return out


def add_events(x, rng, rate, make):
    """Adds short sounds at random times (rate = per second)."""
    t = 0.0
    while True:
        t += rng.expovariate(rate)
        i = int(t * SR)
        if i >= N:
            break
        ev = make(rng)
        for j, v in enumerate(ev):
            if i + j < N:
                x[i + j] += v


def drop(rng):
    n = int(SR * rng.uniform(0.004, 0.012))
    a = rng.uniform(0.05, 0.35)
    return [a * rng.uniform(-1, 1) * math.exp(-6 * j / n) for j in range(n)]


def crackle(rng):
    n = int(SR * rng.uniform(0.002, 0.02))
    a = rng.uniform(0.1, 0.9)
    return [a * rng.uniform(-1, 1) * math.exp(-5 * j / n) for j in range(n)]


def chirp_group(rng):
    f = rng.uniform(4200, 4900)
    out = []
    for _ in range(rng.randint(2, 4)):
        n = int(SR * 0.045)
        out += [0.25 * math.sin(2 * math.pi * f * j / SR) * math.sin(math.pi * j / n) for j in range(n)]
        out += [0.0] * int(SR * 0.03)
    return out


def rain(rng):
    hiss = highpass(lowpass(white(rng), 5000), 400)
    env = smooth_env(rng, 4, 0.25, 0.3)
    x = [h * 0.5 * e for h, e in zip(hiss, env)]
    add_events(x, rng, 60, drop)
    return x


def sea(rng):
    b = lowpass(brown(rng), 900)
    hiss = highpass(lowpass(white(rng), 2500), 300)
    out = [0.0] * N
    period = 7.5
    phase = 0.0
    for i in range(N):
        phase += 1.0 / (SR * period)
        w = 0.5 - 0.5 * math.cos(2 * math.pi * phase)
        w = w ** 2.2
        out[i] = b[i] * (0.25 + 0.75 * w) + hiss[i] * 0.35 * w
    return out


def fire(rng):
    rumble = lowpass(brown(rng, 0.998), 300)
    env = smooth_env(rng, 1.5, 0.4, 0.2)
    x = [r * 1.2 * e for r, e in zip(rumble, env)]
    cr = [0.0] * N
    add_events(cr, rng, 25, crackle)
    cr = highpass(cr, 1200)
    return [a + b * 0.5 for a, b in zip(x, cr)]


def wind(rng):
    x = white(rng)
    env = smooth_env(rng, 3, 0.85, 0.05)
    # band-pass whose centre follows the gusts: two low-passes at a moving cutoff
    y, s1, s2 = [0.0] * N, 0.0, 0.0
    for i in range(N):
        fc = 250 + 900 * env[i]
        a = 1 - math.exp(-2 * math.pi * fc / SR)
        s1 += a * (x[i] - s1)
        s2 += a * (s1 - s2)
        y[i] = (s1 - s2) * (0.25 + env[i])
    return y


def night(rng):
    bg = [v * 0.08 for v in lowpass(brown(rng), 400)]
    add_events(bg, rng, 1.6, chirp_group)
    return bg


def fan(rng):
    b = lowpass(brown(rng, 0.99), 1200)
    hum = [0.04 * math.sin(2 * math.pi * 100 * i / SR) for i in range(N)]
    return [a + h for a, h in zip(b, hum)]


def loop_and_write(x, path, peak):
    x = normalize(x, peak)
    L, X = SR * LEN, SR * XF
    out = x[:L]
    for i in range(X):          # fade the tail (after LEN) into the head, so the loop has no seam
        f = i / X
        out[i] = x[L + i] * (1 - f) + x[i] * f
    w = wave.open(path, 'wb')
    w.setnchannels(1); w.setsampwidth(2); w.setframerate(SR)
    w.writeframes(b''.join(struct.pack('<h', int(max(-1, min(1, v)) * 32767)) for v in out))
    w.close()


if __name__ == '__main__':
    out = sys.argv[1]
    os.makedirs(out, exist_ok=True)
    for name, fn, peak in [('rain', rain, 0.55), ('sea', sea, 0.6), ('fire', fire, 0.6), ('wind', wind, 0.6), ('night', night, 0.5), ('fan', fan, 0.5)]:
        loop_and_write(fn(random.Random(name)), os.path.join(out, name + '.wav'), peak)
        print('made', name)
