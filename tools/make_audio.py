"""Renders the soundtrack and sound effects in online/public/audio.

Both carols are old enough to be in the public domain: "Silent Night" (Gruber, 1818) and
"What Child Is This" (the tune Greensleeves, 16th century). The arrangement and every sound are made here,
so nothing needs a licence. Needs numpy, scipy and ffmpeg:  python tools/make_audio.py
"""
import os, subprocess, sys, tempfile
import numpy as np
from scipy.io import wavfile
from scipy.signal import butter, fftconvolve, sosfilt, sosfiltfilt

SR = 44100
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'online', 'public', 'audio')
rng = np.random.default_rng(1818)
hz = lambda m: 440 * 2 ** ((m - 69) / 12)
tt = lambda s: np.arange(int(s * SR)) / SR


def filt(x, kind, f, order=2):
    return sosfilt(butter(order, f, kind, fs=SR, output='sos'), x, axis=0)


class Mix:
    def __init__(self, seconds):
        self.n = int(seconds * SR)
        self.dry, self.wet = np.zeros((self.n, 2)), np.zeros((self.n, 2))

    def add(self, x, at, gain=1., pan=0., send=.3):
        i = int(at * SR)
        if i < 0: x, i = x[-i:], 0
        if i >= self.n: return
        x = x[:self.n - i]
        if x.ndim == 1:
            a = (pan + 1) * np.pi / 4
            x = np.stack([x * np.cos(a), x * np.sin(a)], 1)
        self.dry[i:i + len(x)] += x * gain
        self.wet[i:i + len(x)] += x * gain * send

    def out(self, hall):
        wet = np.stack([fftconvolve(self.wet[:, c], hall[:, c])[:self.n] for c in (0, 1)], 1)
        return self.dry + wet


def make_hall(seconds=4.2):
    """A large warm hall: low notes ring longest, high ones fade first."""
    t, h = tt(seconds), 0
    for lo, hi, rt, g in ((90, 350, 3.6, .8), (350, 1200, 3.2, 1.), (1200, 3500, 2.2, .7), (3500, 9000, 1.2, .35)):
        h = h + filt(rng.standard_normal((len(t), 2)), 'band', (lo, hi)) * np.exp(-6.9 * t / rt)[:, None] * g
    h *= np.clip(t / .03, 0, 1)[:, None]
    h = np.concatenate([np.zeros((int(.025 * SR), 2)), h])
    return h / np.sqrt((h ** 2).sum(0).mean())


# ---------- instruments ----------
cache = {}

def piano(m, vel, hold):
    """Felt piano: stretched overtones that die away faster the higher they are."""
    key = (m, round(vel * 12))
    if key not in cache:
        f, t = hz(m), tt(6.5)
        x = np.zeros(len(t))
        bright, T = 500 + 1900 * vel, 3.4 * (220 / f) ** .5
        for k in range(1, 15):
            fk = k * f * np.sqrt(1 + .00035 * k * k)
            if fk > 7000: break
            a = k ** -.9 * np.exp(-fk / bright) * (1 - .45 * (k % 7 == 0))
            tau = T / (1 + .42 * (k - 1))
            env = .72 * np.exp(-t / (tau * .45)) + .28 * np.exp(-t / (tau * 1.5))
            for cents in (-.7, .8):
                x += a * .5 * env * np.sin(2 * np.pi * fk * 2 ** (cents / 1200) * t + rng.uniform(0, .6))
        x /= np.abs(x[:SR // 4]).max()
        x *= 1 - np.exp(-t / .004)
        knock = filt(rng.standard_normal(len(t)), 'low', 420) * np.exp(-t / .022)
        cache[key] = x + knock * .10
    x = cache[key][:int((hold + .5) * SR)].copy()
    r = int(.5 * SR)
    if len(x) > r: x[-r:] *= np.cos(np.linspace(0, np.pi / 2, r)) ** 2
    return x * vel


def celesta(m, length=2.6):
    """Music box and celesta: almost pure tones with a small glassy strike."""
    f, t = hz(m), tt(length)
    x = sum(a * np.exp(-t / d) * np.sin(2 * np.pi * f * r * t) for r, a, d in ((1, 1, .85), (2.003, .12, .5), (4.02, .13, .16), (6.8, .04, .06)) if f * r < 12000)
    return x * (1 - np.exp(-t / .0015)) * np.clip((length - t) / .3, 0, 1)


def strings(m, length, attack=.9, release=1.3, bright=1., players=6):
    """A small string section, each player slightly apart in tune, place and vibrato."""
    f, t = hz(m), tt(length + release)
    ph = np.arange(2049) / 2048
    table = np.zeros(2049)
    for k in range(1, 22):
        if f * k > 6000: break
        table += np.sin(2 * np.pi * k * ph + k * k * .7) / k * np.exp(-f * k / (1500 * bright))
    table /= np.sqrt((table ** 2).mean())
    out = np.zeros((len(t), 2))
    for p in range(players):
        cents, rate = rng.uniform(-6, 6), rng.uniform(4.6, 5.6)
        vib = .0022 * np.clip(t / 1.4, 0, 1) * np.sin(2 * np.pi * rate * t + rng.uniform(0, 6)) / rate
        phase = (f * 2 ** (cents / 1200) * (t + vib * 1.2) + rng.random()) % 1
        a = (np.linspace(-.75, .75, players)[p] + 1) * np.pi / 4
        s = np.interp(phase * 2048, np.arange(2049), table) * (1 + .06 * np.sin(2 * np.pi * rng.uniform(.3, .9) * t + p))
        out += np.stack([s * np.cos(a), s * np.sin(a)], 1)
    env = np.sin(np.clip(t / attack, 0, 1) * np.pi / 2) ** 2 * np.cos(np.clip((t - length) / release, 0, 1) * np.pi / 2) ** 2
    return out * env[:, None] / players


def sleigh(length=.28):
    """One shake of sleigh bells."""
    t = tt(length)
    x = sum(np.sin(2 * np.pi * rng.uniform(4200, 9800) * t + rng.uniform(0, 6)) * np.exp(-t / rng.uniform(.025, .075)) * rng.uniform(.4, 1) for _ in range(16))
    return x / 8 * (1 - np.exp(-t / .002))


# ---------- the score (written in C, sounded a tone higher) ----------
KEY = 2
CH = {'C': (48, 0, 4, 7, 14), 'C/E': (52, 48, 4, 7, 12), 'Am': (45, 0, 3, 7, 10), 'Am9': (45, 0, 3, 7, 14), 'Em': (52, 0, 3, 7, 10), 'F': (41, 0, 4, 7, 14), 'G': (43, 0, 4, 7, 12),
      'G7': (43, 0, 4, 7, 10), 'Dm': (50, 0, 3, 7, 10), 'C/G': (43, 48, 4, 7, 12), 'E': (40, 0, 4, 7, 12), 'E7': (40, 0, 4, 7, 10)}

def chord(n):
    c = CH[n]
    if n in ('C/E', 'C/G'): return c[0], [0, 4, 7, 12]
    return c[0], list(c[1:])

def root_class(n): return 0 if n in ('C/E', 'C/G') else chord(n)[0] % 12

SILENT = [(67, 1.5), (69, .5), (67, 1), (64, 3), (67, 1.5), (69, .5), (67, 1), (64, 3), (74, 2), (74, 1), (71, 3), (72, 2), (72, 1), (67, 3),
          (69, 2), (69, 1), (72, 1.5), (71, .5), (69, 1), (67, 1.5), (69, .5), (67, 1), (64, 3), (69, 2), (69, 1), (72, 1.5), (71, .5), (69, 1), (67, 1.5), (69, .5), (67, 1), (64, 3),
          (74, 2), (74, 1), (77, 1.5), (74, .5), (71, 1), (72, 3), (76, 3), (72, 1), (67, 1), (64, 1), (67, 1.5), (65, .5), (62, 1), (60, 3), (60, 3)]
SILENT_CH = 'C C Am Em G G C C/E F F C Am F F C/E Am Dm G7 Am C C/G G7 F C'.split()
VERSE = [(72, 2), (74, 1), (76, 1.5), (78, .5), (76, 1), (74, 2), (71, 1), (67, 1.5), (69, .5), (71, 1)]
GREEN = VERSE + [(72, 2), (69, 1), (69, 1.5), (68, .5), (69, 1), (71, 2), (68, 1), (64, 2), (69, 1)] + VERSE + [(72, 1.5), (71, .5), (69, 1), (68, 1.5), (66, .5), (68, 1), (69, 3), (69, 3)]
CHORUS = [(79, 3), (79, 1.5), (78, .5), (76, 1), (74, 2), (71, 1), (67, 1.5), (69, .5), (71, 1)]
GREEN2 = CHORUS + [(72, 2), (69, 1), (69, 1.5), (68, .5), (69, 1), (71, 2), (68, 1), (64, 3)] + CHORUS + [(72, 1.5), (71, .5), (69, 1), (68, 1.5), (66, .5), (68, 1), (69, 3), (69, 3)]
GREEN_CH = 'Am Am G Em Am F E E7 Am Am G Em F E Am Am'.split()
GREEN2_CH = 'C C G Em Am F E E7 C C G Em F E Am Am'.split()


def music(hall):
    beat = 60 / 70
    bar = 3 * beat
    sections = [('intro', [], ['C', 'F', 'C', 'F']), ('piano', SILENT, SILENT_CH), ('link', [], ['F', 'E7']), ('box', GREEN, GREEN_CH), ('full', GREEN2, GREEN2_CH),
                ('link', [], ['F', 'G7']), ('last', SILENT[23:], SILENT_CH[12:]), ('end', [], ['F', 'C', 'C'])]
    total = sum(len(c) for _, _, c in sections)
    for name, tune, chords in sections: assert not tune or sum(d for _, d in tune) == 3 * len(chords), name
    mx = Mix(.6 + total * bar + 5)
    b0 = .6
    human = lambda: rng.normal(0, .009)
    for name, tune, chords in sections:
        end = name == 'end'
        # accompaniment: rolling piano, and strings underneath
        for i, c in enumerate(chords):
            t0, (root, iv) = b0 + i * bar, chord(c)
            low = root + KEY
            base = 48 + root_class(c) + KEY
            if base > 57: base -= 12
            soft = {'intro': .8, 'link': .8, 'box': .72, 'last': .85, 'end': .7}.get(name, 1.)
            arp = [low, base + iv[2], base + 12 + iv[0], base + 12 + iv[1], base + 12 + iv[0], base + iv[2]]
            if end and i == len(chords) - 1: arp = arp[:1]
            for j, m in enumerate(arp):
                slow = 1 + (.10 * i if end else 0)
                at = t0 + j * beat / 2 * slow + human()
                v = (.34 if j == 0 else .2 + .03 * np.sin(j)) * soft
                mx.add(piano(m, v, bar - j * beat / 2 + .25), at, .62, np.clip((m - 60) / 40, -.5, .5), .45)
            pad = {'intro': .055, 'piano': .05 + .03 * (i >= 8) + .03 * (i >= 16), 'link': .07, 'box': .05, 'full': .115, 'last': .10, 'end': .07}[name]
            for m, g in ((low if low > 40 else low + 12, 1.), (base + iv[2], .8), (base + 12 + iv[1], .75), (base + 12 + iv[3] - 12, .5)):
                mx.add(strings(m, bar * (1.6 if end and i == len(chords) - 1 else 1.02), bright=.8), t0 - .25, pad * g, 0, .7)
        # melody
        at = b0
        for k, (m, d) in enumerate(tune):
            m, t0 = m + KEY, at + human()
            phrase = .5 + .08 * np.sin((at - b0) / (4 * bar) * np.pi % np.pi)
            if name in ('piano', 'last', 'full'):
                mx.add(piano(m, phrase if name != 'full' else phrase * .85, d * beat + .35), t0, .8, .05, .5)
            if name == 'box':
                mx.add(celesta(m + 12), t0, .085, .22, .9)
                mx.add(piano(m, .28, d * beat + .3), t0 + .01, .55, -.05, .5)
            if name == 'full':
                mx.add(strings(m, d * beat, .28, .55, 1.15, 8), t0 - .06, .085, 0, .8)
            if name == 'last' and d >= 1:
                mx.add(celesta(m + 12), t0, .05, .25, .9)
                mx.add(strings(m, d * beat, .35, .7, 1., 6), t0 - .06, .05, 0, .8)
            at += d * beat
        # far-off music box drops in the quiet places
        if name in ('intro', 'link', 'end'):
            for i in range(len(chords)):
                for j, n in enumerate((79, 84, 86) if i % 2 == 0 else (84, 81)):
                    mx.add(celesta(n + KEY), b0 + i * bar + (1 + j * .5) * beat + human(), .035, rng.uniform(-.5, .5), 1.1)
        b0 += len(chords) * bar
    x = mx.out(hall * .55)
    x = filt(filt(x, 'high', 38), 'low', 9500, 1)
    n = int(4.2 * SR)
    x[-n:] *= (np.cos(np.linspace(0, np.pi / 2, n)) ** 2)[:, None]
    return x


# ---------- sound effects ----------
def noise(s, lo, hi): return filt(rng.standard_normal((int(s * SR), 2)), 'band', (lo, hi))

def fx(hall):
    D = [62, 66, 69, 74, 78, 81, 86, 90, 93, 98]
    out = {}
    # Shaking the globe: wind, sleigh bells and strings rising for 5.3 seconds, then a warm chord as the gifts appear
    m, t = Mix(10), tt(5.6)
    rise = np.clip(t / 5.2, 0, 1) * np.clip((5.6 - t) / .35, 0, 1)
    for lo, hi, sp, ph in ((200, 480, .33, 0), (450, 1000, .47, 1.5), (900, 2000, .61, 3), (1800, 3800, .74, 4.2)):
        sw = (.5 + .5 * np.sin(2 * np.pi * sp * t + ph)) ** 2
        pan = np.sin(2 * np.pi * sp * .7 * t + ph)
        m.add(noise(5.6, lo, hi) * (rise * (.25 + sw))[:, None] * np.stack([1 - .5 * pan, 1 + .5 * pan], 1), 0, .20, 0, .35)
    at, k = .05, 0
    while at < 5.1:
        m.add(sleigh(), at, (.15 if k % 3 == 0 else .08) * (.55 + at / 9), rng.uniform(-.4, .4), .5); at += .25 - .016 * at; k += 1
    for n, g in ((50, 1), (57, 1), (62, .8), (64, .8), (69, .8), (74, .7)):
        s = strings(n, 5.1, 4.6, .35, 1.2)
        s *= (1 - .35 * (.5 + .5 * np.sin(2 * np.pi * 9 * tt(len(s) / SR))))[:len(s), None]
        m.add(s, .1, .085 * g, 0, .5)
    for j in range(22): m.add(celesta(D[j % 5] + 12 * (j // 5 % 3) + 0, 1.4), 2.2 + j * .14, .02 + j * .002, np.sin(j), .9)
    for j, n in enumerate((38, 50, 57, 62, 66, 69, 74, 78)): m.add(strings(n, 1.6, .06, 2.4, 1.1), 5.3 + j * .012, .075, 0, .7)
    for j, n in enumerate((74, 78, 81, 86, 90)): m.add(celesta(n, 3.2), 5.3 + j * .05, .12, (j - 2) * .3, .9)
    b = tt(1.4); m.add(np.sin(2 * np.pi * (46 * b + 5 * (1 - np.exp(-b * 18)))) * np.exp(-b / .35) * (1 - np.exp(-b / .004)), 5.3, .32, 0, .3)
    out['storm'] = m
    # The gift lands in the snow and bounces twice
    m = Mix(2.4)
    for at, g in ((.45, 1), (.68, .42), (.91, .18)):
        q = tt(.4)
        m.add(np.sin(2 * np.pi * (72 * q + 3 * (1 - np.exp(-q * 30)))) * np.exp(-q / .07) * (1 - np.exp(-q / .003)), at, .55 * g, 0, .25)
        c = noise(.22, 900, 4200) * np.exp(-tt(.22) / .035)[:, None] * (.4 + .6 * np.abs(rng.standard_normal((int(.22 * SR), 1))))
        m.add(c, at, .16 * g, 0, .2); m.add(sleigh(), at + .01, .12 * g, .1, .5)
    out['land'] = m
    # Unwrapping: torn paper, a soft lift, then a harp-like climb into a glowing chord
    m, t = Mix(6.5), tt(.5)
    rip = np.repeat(rng.random(250) ** 2.5, int(.5 * SR) // 250 + 1)[:len(t)]
    m.add(noise(.5, 1500, 8000) * (filt(rip, 'low', 300) * np.sin(np.pi * t / .5) ** .6)[:, None], 0, .42, 0, .15)
    w = tt(.9); m.add(noise(.9, 350, 1600) * (np.sin(np.pi * np.clip(w / .9, 0, 1)) ** 2)[:, None], .15, .17, 0, .4)
    for j, n in enumerate(D[1:] + [102]): m.add(celesta(n, 2.6), .4 + j * .085, .115 - j * .006, (j % 2 - .5) * .8, .9)
    for n, g in ((50, 1), (57, .9), (62, .9), (66, .8), (69, .8), (76, .5)): m.add(strings(n, 2.6, .7, 2.4, 1.1), .45, .085 * g, 0, .8)
    for j in range(18): m.add(celesta(int(rng.choice([86, 90, 93, 98, 102])), 1.2), 1.3 + j * .13 + rng.uniform(0, .06), .032 * (1 - j / 22), rng.uniform(-.9, .9), 1.1)
    out['unwrap'] = m
    # Small ones
    m = Mix(2.2)
    for j, n in enumerate((74, 78, 81, 86)): m.add(celesta(n, 1.8), j * .085, .16, (j - 1.5) * .2, .6)
    m.add(sleigh(), .3, .1, .2, .5); out['join'] = m
    m = Mix(1.4); m.add(celesta(86, 1.1), 0, .13, -.1, .5); m.add(celesta(93, 1.1), .07, .09, .2, .6); out['pop'] = m
    m = Mix(.5); q = tt(.12)
    m.add(np.sin(2 * np.pi * 620 * q) * np.exp(-q / .012) * (1 - np.exp(-q / .001)), 0, .16, 0, .12); m.add(celesta(81, .4), .004, .04, 0, .3); out['tap'] = m
    m = Mix(1.8)
    for j in range(4): m.add(sleigh(), j * .13, .16 - j * .03, (j % 2 - .5) * .5, .5)
    m.add(noise(.9, 500, 2400) * (np.sin(np.pi * tt(.9) / .9) ** 2)[:, None], 0, .07, 0, .3); out['shake'] = m
    # The gift strains before it opens: a rising shimmer over a quickening heartbeat
    m, t = Mix(2.6), tt(1.9)
    for n, g in ((57, 1), (61, .8), (64, .9), (67, .7), (69, .8)):
        s = strings(n, 1.75, 1.6, .18, 1.5); s *= (.6 + .4 * np.sin(2 * np.pi * 11 * tt(len(s) / SR)))[:len(s), None]; m.add(s, 0, .12 * g, 0, .5)
    m.add(noise(1.9, 900, 5200) * (np.clip(t / 1.8, 0, 1) ** 2.2 * np.clip((1.9 - t) / .06, 0, 1))[:, None], 0, .13, 0, .3)
    at, gap = 0., .42
    while at < 1.8:
        q = tt(.22); m.add(np.sin(2 * np.pi * (58 * q + 3 * (1 - np.exp(-q * 30)))) * np.exp(-q / .06) * (1 - np.exp(-q / .004)), at, .34 + at * .12, 0, .15); m.add(sleigh(), at, .05 + at * .05, .2, .4); at += gap; gap = max(.09, gap * .78)
    out['charge'] = m
    # A far-off firework: soft thump, then crackle
    m, q = Mix(1.9), tt(.5)
    m.add(np.sin(2 * np.pi * (70 * q + 4 * (1 - np.exp(-q * 22)))) * np.exp(-q / .09) * (1 - np.exp(-q / .003)), 0, .4, 0, .7)
    m.add(noise(.5, 200, 1400) * np.exp(-q / .07)[:, None], 0, .2, 0, .8)
    for j in range(26): k = tt(.03); m.add(noise(.03, 2500, 8000) * np.exp(-k / .004)[:, None], .12 + rng.random() ** 1.5 * .9, .12 * rng.random(), rng.uniform(-.7, .7), .6)
    out['spark'] = m
    return {k: v.out(hall * .4) for k, v in out.items()}


def save(x, name, rate, lufs=None, peak=None):
    x = x / np.abs(x).max() * (peak or .7)
    if name != 'music': n = int(.04 * SR); x[-n:] *= np.linspace(1, 0, n)[:, None]
    wav = os.path.join(tempfile.gettempdir(), f'santa_{name}.wav')
    if lufs is not None:
        wavfile.write(wav, SR, x.astype(np.float32))
        log = subprocess.run(['ffmpeg', '-hide_banner', '-nostats', '-i', wav, '-af', 'ebur128', '-f', 'null', '-'], capture_output=True, text=True).stderr
        now = float(log.rsplit('I:', 1)[1].split('LUFS')[0]); x = x * 10 ** ((lufs - now) / 20)
    wavfile.write(wav, SR, x.astype(np.float32))
    subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-i', wav, '-c:a', 'aac', '-b:a', rate, '-movflags', '+faststart', '-map_metadata', '-1', os.path.join(OUT, name + '.m4a')], check=True)
    os.remove(wav)
    print(f'{name:8} {len(x) / SR:6.1f}s  peak {np.abs(x).max():.2f}  {os.path.getsize(os.path.join(OUT, name + ".m4a")) / 1024:.0f} KB')


if __name__ == '__main__':
    os.makedirs(OUT, exist_ok=True)
    hall = make_hall()
    if 'fx' not in sys.argv: save(music(hall), 'music', '96k', lufs=-21)
    if 'music' not in sys.argv:
        for k, v in fx(hall).items(): save(v, k, '96k', peak={'storm': .6, 'unwrap': .6, 'land': .6, 'join': .4, 'shake': .3, 'pop': .28, 'tap': .22, 'charge': .5, 'spark': .3}[k])
