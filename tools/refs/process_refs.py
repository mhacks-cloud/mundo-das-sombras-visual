"""Recorte das imagens de referência (art/references) em sprites com fundo transparente.

Uso (Python 3.10+, fora do jogo; o resultado em PNG fica versionado em client/public/assets):
    python -m venv .venv && .venv/Scripts/pip install pillow numpy opencv-python-headless
    .venv/Scripts/python tools/refs/process_refs.py [nome ...]

Personagens: GrabCut com retângulo inicial + dicas por imagem (faixas que são sempre fundo, como o círculo
mágico do chão, que vira efeito separado no jogo), depois só o maior componente conectado (folhas soltas,
orbes e faíscas saem do sprite e são recriados como efeitos independentes).
Folhas de monstros (fundo branco): inundação a partir das bordas + componentes conectados, um PNG por criatura.
"""
import json, os, sys
import numpy as np
import cv2
from PIL import Image

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
REF = os.path.join(ROOT, 'art', 'references')
OUT = os.path.join(ROOT, 'art', 'processed')

# rect = (x0, y0, x1, y1) em frações da imagem; bg = retângulos (frações) que são sempre fundo
CHARS = {
    'cavaleiro': dict(rect=(0.01, 0.02, 0.84, 0.90),
                      fg=[(0.335, 0.088, 0.365, 0.10), (0.38, 0.25, 0.52, 0.55), (0.64, 0.28, 0.76, 0.55),
                          (0.60, 0.79, 0.68, 0.84), (0.06, 0.58, 0.14, 0.64)]),
    'mago': dict(rect=(0.07, 0.0, 0.90, 0.86),
                 fg=[(0.15, 0.07, 0.19, 0.11), (0.195, 0.30, 0.205, 0.60), (0.35, 0.40, 0.60, 0.70),
                     (0.40, 0.15, 0.48, 0.20), (0.40, 0.74, 0.60, 0.77)],
                 bg=[(0.73, 0.04, 0.95, 0.25), (0.0, 0.83, 1.0, 1.0), (0.0, 0.76, 0.24, 1.0), (0.80, 0.76, 1.0, 1.0)],
                 fx=[((0.0, 0.72, 1.0, 1.0), 'cyan')]),
    'arqueiro': dict(rect=(0.06, 0.02, 0.96, 0.92), fg=[(0.40, 0.35, 0.55, 0.55)]),
    'healer': dict(rect=(0.05, 0.0, 0.88, 0.86),
                   fg=[(0.15, 0.09, 0.20, 0.13), (0.38, 0.40, 0.58, 0.70), (0.40, 0.14, 0.48, 0.18),
                       (0.36, 0.72, 0.60, 0.76)],
                   bg=[(0.66, 0.05, 0.92, 0.33), (0.0, 0.82, 1.0, 1.0), (0.0, 0.74, 0.12, 1.0), (0.82, 0.74, 1.0, 1.0)],
                   fx=[((0.0, 0.79, 1.0, 1.0), 'gold')]),
    'assassino': dict(rect=(0.02, 0.10, 0.92, 0.88),
                      fg=[(0.40, 0.35, 0.55, 0.55), (0.45, 0.16, 0.52, 0.22), (0.13, 0.80, 0.18, 0.84),
                          (0.57, 0.73, 0.64, 0.77)],
                      bg=[(0.72, 0.28, 0.97, 0.455)]),
    'necromante': dict(rect=(0.03, 0.02, 0.70, 0.86),
                       fg=[(0.06, 0.08, 0.10, 0.11), (0.25, 0.35, 0.45, 0.70), (0.30, 0.14, 0.36, 0.18),
                           (0.30, 0.76, 0.44, 0.80)],
                       bg=[(0.0, 0.36, 0.035, 0.50), (0.60, 0.40, 1.0, 1.0)]),
    # o esqueleto que sai do chão vira a invocação do necromante
    'necromante_servo': dict(src='necromante', rect=(0.58, 0.42, 0.98, 0.84),
                             fg=[(0.80, 0.54, 0.84, 0.58), (0.78, 0.62, 0.84, 0.68)],
                             fx=[((0.0, 0.0, 1.0, 1.0), 'smoke')]),
}


def frac_rect(r, w, h):
    return int(r[0] * w), int(r[1] * h), int(r[2] * w), int(r[3] * h)


def largest_component(mask, keep_min=0.0):
    n, lab, stats, _ = cv2.connectedComponentsWithStats(mask.astype(np.uint8), 8)
    if n <= 1:
        return mask
    areas = stats[1:, cv2.CC_STAT_AREA]
    best = 1 + int(np.argmax(areas))
    keep = lab == best
    if keep_min > 0:
        for i, a in enumerate(areas, start=1):
            if a >= keep_min * areas.max():
                keep |= lab == i
    return keep


def fx_mask(rgb, kind):
    r, g, b = rgb[..., 0].astype(int), rgb[..., 1].astype(int), rgb[..., 2].astype(int)
    v = np.maximum(np.maximum(r, g), b)
    if kind == 'cyan':
        return (b > 150) & (g > 110) & (r < 150) & (v > 150)
    if kind == 'gold':
        return (r > 190) & (g > 150) & (b < 150) & (v > 190)
    if kind == 'smoke':  # fumaça verde saturada (os ossos são claros e pouco saturados)
        mn = np.minimum(np.minimum(r, g), b)
        return (g > r + 40) & (g > b + 30) & ((v - mn) > 0.45 * np.maximum(v, 1)) & (v < 235)
    return np.zeros(r.shape, bool)


def cut_character(name, cfg):
    rgba = np.asarray(Image.open(os.path.join(REF, cfg.get('src', name) + '.webp')).convert('RGBA'))
    src = Image.fromarray(rgba[..., :3].copy(), 'RGB')
    img = cv2.cvtColor(np.asarray(src), cv2.COLOR_RGB2BGR)
    h, w = img.shape[:2]
    mask = np.full((h, w), cv2.GC_BGD, np.uint8)
    x0, y0, x1, y1 = frac_rect(cfg['rect'], w, h)
    mask[y0:y1, x0:x1] = cv2.GC_PR_FGD
    for r in cfg.get('bg', []):
        a0, b0, a1, b1 = frac_rect(r, w, h)
        mask[b0:b1, a0:a1] = cv2.GC_BGD
    # fundo provável: pixels escuros e pouco saturados (pedra, ruínas, céu)
    hsv = cv2.cvtColor(img, cv2.COLOR_BGR2HSV)
    dark = (hsv[..., 2] < 70) & (hsv[..., 1] < 90)
    mask[(mask == cv2.GC_PR_FGD) & dark] = cv2.GC_PR_BGD
    for r, kind in cfg.get('fx', []):
        a0, b0, a1, b1 = frac_rect(r, w, h)
        sub = mask[b0:b1, a0:a1]
        sub[fx_mask(np.asarray(src)[b0:b1, a0:a1], kind)] = cv2.GC_BGD
    for r in cfg.get('fg', []):
        a0, b0, a1, b1 = frac_rect(r, w, h)
        mask[b0:b1, a0:a1] = cv2.GC_FGD
    mask[rgba[..., 3] < 128] = cv2.GC_BGD
    bgd, fgd = np.zeros((1, 65), np.float64), np.zeros((1, 65), np.float64)
    cv2.grabCut(img, mask, None, bgd, fgd, 6, cv2.GC_INIT_WITH_MASK)
    fg = (mask == cv2.GC_FGD) | (mask == cv2.GC_PR_FGD)
    fg = cv2.morphologyEx(fg.astype(np.uint8), cv2.MORPH_OPEN, np.ones((3, 3), np.uint8)) > 0
    fg = largest_component(fg)
    # fecha buracos internos pequenos (entre braço e corpo ficam de fora se forem grandes)
    filled = fg.copy().astype(np.uint8)
    inv = (1 - filled).astype(np.uint8)
    n, lab, stats, _ = cv2.connectedComponentsWithStats(inv, 4)
    for i in range(1, n):
        x, y, ww, hh, area = stats[i]
        touches = x == 0 or y == 0 or x + ww >= w or y + hh >= h
        if not touches and area < 900:
            filled[lab == i] = 1
    rgba = np.dstack([np.asarray(src), filled * 255]).astype(np.uint8)
    ys, xs = np.nonzero(filled)
    box = (xs.min(), ys.min(), xs.max() + 1, ys.max() + 1)
    return Image.fromarray(rgba, 'RGBA').crop(box)


def cut_sheet(name):
    rgba_all = np.asarray(Image.open(os.path.join(REF, name + '.webp')).convert('RGBA'))
    src = Image.fromarray(rgba_all[..., :3].copy(), 'RGB')
    h, w = rgba_all.shape[:2]
    # a folha já vem com fundo transparente: alfa >= 128 é criatura (borda binária, sem halo)
    fg = (rgba_all[..., 3] >= 128).astype(np.uint8)
    fg = cv2.morphologyEx(fg, cv2.MORPH_OPEN, np.ones((2, 2), np.uint8))
    # junta partes da mesma criatura (asas finas, cajados) antes de separar
    joined = cv2.dilate(fg, np.ones((3, 3), np.uint8))
    n, lab, stats, _ = cv2.connectedComponentsWithStats(joined, 8)
    out = []
    for i in range(1, n):
        x, y, ww, hh, area = stats[i]
        if area < 250:
            continue
        m = (lab[y:y + hh, x:x + ww] == i) & (fg[y:y + hh, x:x + ww] > 0)
        rgba = np.dstack([np.asarray(src)[y:y + hh, x:x + ww], m * 255]).astype(np.uint8)
        out.append(((y + hh // 2) // 1, x, Image.fromarray(rgba, 'RGBA'), (int(x), int(y), int(ww), int(hh))))
    # ordem de leitura: linhas (pela base aproximada), depois x
    out.sort(key=lambda t: (t[3][1] + t[3][3], t[1]))
    rows, cur, last = [], [], None
    for item in sorted(out, key=lambda t: t[3][1] + t[3][3]):
        base = item[3][1] + item[3][3]
        if last is not None and base - last > 22:
            rows.append(cur); cur = []
        cur.append(item); last = base
    if cur:
        rows.append(cur)
    ordered = [it for row in rows for it in sorted(row, key=lambda t: t[1])]
    return [(img, box) for _, _, img, box in ordered]


def main(names):
    os.makedirs(OUT, exist_ok=True)
    report = {}
    for name, cfg in CHARS.items():
        if names and name not in names:
            continue
        im = cut_character(name, cfg)
        im.save(os.path.join(OUT, name + '.png'))
        report[name] = im.size
        print(name, im.size)
    for sheet in ('monstros-a', 'monstros-b'):
        if names and sheet not in names:
            continue
        d = os.path.join(OUT, sheet)
        os.makedirs(d, exist_ok=True)
        for f in os.listdir(d):
            os.remove(os.path.join(d, f))
        items = cut_sheet(sheet)
        boxes = []
        for i, (im, box) in enumerate(items):
            im.save(os.path.join(d, f'{i:03d}.png'))
            boxes.append(box)
        report[sheet] = len(items)
        with open(os.path.join(d, 'boxes.json'), 'w') as fh:
            json.dump(boxes, fh)
        print(sheet, len(items), 'criaturas')


if __name__ == '__main__':
    main(sys.argv[1:])
