"""Generate Wildglide's animal material maps with Python, Pillow, numpy, scipy.
Run from any directory. The runtime only needs the resulting WebP files.
"""
from pathlib import Path
import math
import random

import numpy as np
from PIL import Image, ImageDraw
from scipy.ndimage import map_coordinates, gaussian_filter

ART = Path(__file__).resolve().parents[1] / "art"
rng = np.random.default_rng(11737)
r = random.Random(1982)


def noise(x, y, w, h):
    """Continuous, tileable unit noise at the requested feature scale."""
    return map_coordinates(rng.normal(size=(h, w)), [y * h, x * w], order=2, mode="grid-wrap")


def fxrgb(g, alpha=255, warmth=0):
    channels = [g + warmth, g, g - warmth, np.full_like(g, alpha) if np.isscalar(alpha) else alpha]
    return Image.fromarray(np.uint8(np.clip(np.stack(channels, axis=2), 0, 255)))


def fox():
    image = Image.new("RGBA", (1024, 1024), "white")
    y, x = np.indices((768, 1024)) / np.array([768, 1024])[:, None, None]
    flow = x + noise(x, y, 8, 4) * .005 + noise(x, y, 31, 13) * .0014 + noise(x, y, 89, 39) * .0007
    # Guard hairs over unevenly curling underfur.
    fleck = noise(flow, y, 702, 76)
    velvet = noise(flow, y, 264, 31)
    depth = noise(flow, y, 72, 20)
    g = 190 + np.clip(fleck * 47 + velvet * 26 + depth * 19 + rng.normal(size=x.shape) * 12, -121, 61)
    warm = np.clip(depth * 13 + velvet * 5, -12, 21)
    image.paste(fxrgb(g, warmth=warm), (0, 0))

    # Each tuft has long, tapered guard hairs and a softer, wider undercoat.
    for n in range(4):
        patch = Image.new("RGBA", (480, 480), (0, 0, 0, 0))
        draw = ImageDraw.Draw(patch)
        for i in range(52):
            x0 = r.uniform(.04, .96)
            x1 = x0 * .80 + .10 + r.gauss(0, .095)
            x1 += [.12, -.065, .0, .02][n]
            x1 = min(max(x1, .05), .96)
            tip = .48 + .39 * (1 - 1.8 * abs(x0 - .5)) + r.gauss(0, .15)
            if n == 1: tip += .21 * (x0 - .5)
            if n == 3: tip -= .39 * math.exp(-((x0 - .56) / .16)**2)
            tip = min(tip, .985)
            root = .080 + r.uniform(-.05, .26)
            w = r.uniform(.003, .014)
            g = r.randint(96, 251)
            bend = r.uniform(-.07, .07)
            edge = [(480*(x0 + (x1 - x0)*t*t + bend*math.sin(math.pi*t) + side*w*(1 - t)),
                     480*(root + (tip - root)*t))
                    for side in (-1, 1)
                    for t in (np.linspace(0, 1, 9) if side < 0 else np.linspace(1, 0, 9))]
            draw.polygon(edge, (g, g, g, 255))
        image.paste(patch.resize((240, 240), Image.Resampling.LANCZOS), (240*n, 776))
    image.save(ART / "predator-fox.webp", quality=81, method=5)



def ease(lo, hi, x):
    s = np.clip((x - lo)/(hi - lo), 0, 1)
    return s*s*(3 - 2*s)


def feather(w, h, style):
    """Barbs run diagonally out from a tapering rachis."""
    y, x = np.indices((h, w)) / np.array([h, w])[:, None, None]
    u = x - .5 + .011 * np.sin(y * 4.7)
    a = 2 * np.abs(u)
    diagonal = y - (.34 + .07*x) * w/h * a**1.4
    fine = noise(x, diagonal, 3, int(h*.72))
    streaks = noise(x, diagonal, 6, int(h*.14))
    dust = noise(x, y, 22, 52)
    band = y + .007 * dust + .031 * a ** 2 + .023 * x
    bars = ease(.24, .72, np.sin(2 * np.pi * band * 5.1))
    shaft = ease(.031 - y*.016, .009 - y*.006, np.abs(u))
    center = np.exp(-a*a*11)
    edge = ease(.68, .99, a)
    if style == "secondary":
        g = 230 - 37*center - 155*bars*ease(.08, .25, y)
        g *= 1 - .57 * ease(.836, .953, y)
        g += 104*ease(.967, .998, y)
    elif style == "primary":
        g = 165 + 42*edge + 28*center - 57*bars*ease(.07, .42, y)
        g *= 1 - .49 * ease(.6, .92, band)
        g += 83*ease(.97, .993, y)
    elif style == "tail":
        g = 189 + 23*center - 19*edge - 23*bars*ease(.22, .07, y)
        g *= 1 - .89 * ease(.84, .865, y - .018 * a) * ease(.96, .91, y - .02*a)
        g += 48*ease(.94, .99, y)
    elif style == "covert":
        g = 145 + 87*edge + 83*ease(.89, .996, y) - 25*bars
    elif style == "breast":
        g = 220 - 163*ease(.44 + y*.25, .085, a)*ease(.96, .48, y)
    elif style == "down":
        g = 211 - 44*center + 33*edge
    elif style == "belly":
        g = 221 - 165*ease(.28, .63, np.sin((y + a*.55 + dust*.03) * 5.7))
    else:
        g = 116 + 112*edge + 83*ease(.88, .99, y) + 35*center
    g = g * (1 - shaft) + (223 - y*58)*shaft
    g += fine*23 + streaks*19 + dust*8
    alpha = 255 * ease(.99, .955, a + .031 * fine)
    # Nicks in the vane break up the outer contours.
    for _ in range(7):
        start = r.uniform(.25, .84)
        side = r.choice((-1, 1))
        alpha *= 1 - ease(.007, .001, abs(diagonal - start)) * ease(.27, .88, u*side*2)
    return fxrgb(g, alpha=alpha, warmth=streaks*6)


def hawk():
    image = Image.new("RGBA", (1024, 1024), "white")
    for n, style in enumerate(["secondary", "primary", "tail", "covert"]):
        image.paste(feather(156, 520, style), (156*n, 0))
    for n, style in enumerate(["breast", "down", "belly", "saddle"]):
        image.paste(feather(200, 260, style), (624 + 200*(n % 2), 260*(n // 2)))
    # Fine tessellated contour feathers for the head, torso and wing edges.
    y, x = np.indices((448, 1024)) / np.array([448, 1024])[:, None, None]
    xx = x + noise(x, y, 16, 5)*.004 + noise(x, y, 48, 16)*.0015
    yy = y + noise(x, y, 12, 9)*.018
    u = (xx * 23 + np.floor(yy * 8) * .5) % 1 - .5
    k = (yy * 8) % 1
    edge = np.hypot(u*1.84, k)
    dark = ease(.78, .97, edge) * ease(1.19, 1, edge)
    shaft = np.exp(-3700*u*u) * ease(.81, .39, k)
    barbs = noise(x, yy - u*u*.054, 67, 335)
    g = 191 + barbs * 14 + noise(xx, y, 721, 45)*38 + noise(xx, yy, 86, 22)*19 + rng.normal(size=x.shape)*8
    g += gaussian_filter(shaft * 46 + dark * 19 - 32 * np.exp(-u*u*33), 1.12)
    image.paste(fxrgb(g), (0, 520))
    image.save(ART / "predator-hawk.webp", quality=85, method=5)


if __name__ == "__main__":
    fox()
    hawk()
