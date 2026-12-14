"""Gera as folhas de animação TEMPORÁRIAS a partir dos recortes (art/processed) e os efeitos tirados das referências.

    .venv/Scripts/python tools/refs/bake_anims.py

Cada personagem vira uma folha de 24 quadros (descanso 4, andar 6, ataque 4, conjurar 4, dano 2, derrota 4) feita
com deformações reais da imagem (respiração do tronco, balanço da barra da roupa, inclinação, passada, estocada,
queda girando sobre os pés), não só aumento/redução. São quadros provisórios: quando houver quadros desenhados à mão,
basta trocar o PNG mantendo a grade e os nomes no baked.json. A lista do que falta produzir está em docs/assets-pendentes.md.
"""
import json, math, os
import numpy as np
import cv2
from PIL import Image

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
PROC = os.path.join(ROOT, 'art', 'processed')
REF = os.path.join(ROOT, 'art', 'references')
ASSETS = os.path.join(ROOT, 'client', 'public', 'assets')
BAKED = os.path.join(ROOT, 'art', 'baked.json')

WORLD_H = 50  # altura do herói no mundo (o tile tem 32x20); a textura é mais fina e entra com escala < 1
HERO_ANIMS = {'idle': 4, 'walk': 6, 'atk': 4, 'cast': 4, 'hurt': 2, 'down': 4}
MON_ANIMS = {'idle': 4, 'walk': 4, 'atk': 4, 'cast': 2, 'hurt': 2, 'down': 4}

# altura da textura, ponto da cabeça (frações do recorte) para o retrato, efeitos (mão/peito/cabeça em frações)
HEROES = {
    'cavaleiro': dict(h=150, world=52, head=(0.58, 0.13), hand=(0.42, 0.62), facing=1, cloth=((340, 18), 0.35), looks={'azul': 215, 'verde': 135}),
    'mago': dict(h=146, world=52, head=(0.50, 0.17), hand=(0.82, 0.32), facing=1, cloth=((222, 280), 0.25), looks={'azul': 200, 'verde': 140}),
    'arqueiro': dict(h=150, world=50, head=(0.38, 0.17), hand=(0.88, 0.33), facing=1, cloth=((80, 170), 0.25), looks={'azul': 210, 'verde': 28}),
    'healer': dict(h=146, world=50, head=(0.56, 0.12), hand=(0.88, 0.40), facing=1, cloth=((340, 18), 0.35), looks={'azul': 215, 'verde': 140}),
    'assassino': dict(h=136, world=46, head=(0.52, 0.12), hand=(0.88, 0.44), facing=1, cloth=((335, 20), 0.35), looks={'azul': 210, 'verde': 110}),
    'necromante': dict(h=156, world=56, head=(0.60, 0.10), hand=(0.92, 0.20), facing=1, cloth=((255, 325), 0.25), looks={'azul': 205, 'verde': 125}),
}
# rótulo de cada aparência por classe (as chaves salvas continuam violeta/azul/verde)
LOOK_LABELS = {
    'cavaleiro': {'violeta': 'Carmesim', 'azul': 'Azul', 'verde': 'Verde'},
    'mago': {'violeta': 'Índigo', 'azul': 'Azul', 'verde': 'Verde'},
    'arqueiro': {'violeta': 'Musgo', 'azul': 'Azul', 'verde': 'Outono'},
    'healer': {'violeta': 'Carmesim', 'azul': 'Azul', 'verde': 'Verde'},
    'assassino': {'violeta': 'Sangue', 'azul': 'Noite', 'verde': 'Veneno'},
    'necromante': {'violeta': 'Violeta', 'azul': 'Azul', 'verde': 'Verde'},
}


def recolor(rgba, cloth, hue):
    """Troca só o matiz da roupa (faixa de matiz + saturação mínima); metal, ouro, pele e brilhos ficam iguais."""
    (h0, h1), smin = cloth
    rgb = rgba[..., :3].copy()
    hsv = cv2.cvtColor(rgb, cv2.COLOR_RGB2HSV_FULL).astype(np.int32)
    hdeg = hsv[..., 0] * 360 / 256
    inr = (hdeg >= h0) & (hdeg <= h1) if h0 < h1 else (hdeg >= h0) | (hdeg <= h1)
    m = inr & (hsv[..., 1] >= smin * 255) & (rgba[..., 3] > 0)
    center = ((h0 + ((h1 - h0) % 360) / 2) % 360)
    delta = ((hdeg - center + 180) % 360) - 180  # mantém a variação de matiz dentro da faixa
    newh = ((hue + delta * 0.6) % 360) * 256 / 360
    hsv[..., 0] = np.where(m, newh, hsv[..., 0])
    out = rgba.copy()
    out[..., :3] = cv2.cvtColor(np.clip(hsv, 0, 255).astype(np.uint8), cv2.COLOR_HSV2RGB_FULL)
    return out


def load_rgba(path):
    return np.asarray(Image.open(path).convert('RGBA')).copy()


def downscale(rgba, h):
    """Redução por área com alfa pré-multiplicado e borda binária (sem halo), para manter o aspecto de pixel art."""
    H0, W0 = rgba.shape[:2]
    w = max(1, round(W0 * h / H0))
    a = rgba[..., 3:4].astype(np.float32) / 255
    pre = rgba[..., :3].astype(np.float32) * a
    pre_s = cv2.resize(pre, (w, h), interpolation=cv2.INTER_AREA)
    a_s = cv2.resize(a[..., 0], (w, h), interpolation=cv2.INTER_AREA)
    rgb = np.where(a_s[..., None] > 1e-3, pre_s / np.maximum(a_s[..., None], 1e-3), 0)
    alpha = (a_s >= 0.45).astype(np.float32)
    out = np.dstack([np.clip(rgb, 0, 255), alpha * 255]).astype(np.uint8)
    out[alpha == 0] = 0
    return out


def clean_specks(rgba, keep=0.03):
    """Tira pedacinhos soltos que sobram do recorte (só fica o corpo e partes grandes)."""
    a = (rgba[..., 3] > 0).astype(np.uint8)
    n, lab, stats, _ = cv2.connectedComponentsWithStats(a, 8)
    if n <= 2:
        return rgba
    areas = stats[1:, cv2.CC_STAT_AREA]
    big = areas.max()
    out = rgba.copy()
    for i, ar in enumerate(areas, start=1):
        if ar < keep * big:
            out[lab == i] = 0
    return out


def deshadow(rgba):
    """As folhas de monstros trazem uma sombra escura desenhada embaixo; o jogo desenha a própria sombra.
    Inunda a partir da base por pixels escuros e pouco saturados (só no terço de baixo) e guarda 1 px de contorno."""
    h, w = rgba.shape[:2]
    rgb = rgba[..., :3].astype(int)
    mx, mn = rgb.max(axis=2), rgb.min(axis=2)
    dark = (rgba[..., 3] > 0) & (mx < 58) & ((mx - mn) < 26)
    band = np.zeros_like(dark)
    band[int(h * 0.6):] = True
    cand = (dark & band).astype(np.uint8)
    n, lab = cv2.connectedComponents(cand, connectivity=4)
    seeds = set(np.unique(lab[-3:][cand[-3:] > 0])) - {0}
    shadow = np.isin(lab, list(seeds))
    body = (rgba[..., 3] > 0) & ~shadow
    near = cv2.dilate(body.astype(np.uint8), np.array([[0, 0, 0], [0, 1, 0], [0, 1, 0]], np.uint8)) > 0  # logo abaixo do corpo
    out = rgba.copy()
    out[shadow & ~near] = 0
    return out


def feet_x(rgba):
    a = rgba[..., 3] > 0
    ys = np.nonzero(a.any(axis=1))[0]
    bottom = ys.max()
    band = a[max(0, bottom - max(3, rgba.shape[0] // 14)):bottom + 1]
    xs = np.nonzero(band.any(axis=0))[0]
    return int((xs.min() + xs.max()) / 2), int(bottom)


def warp(src, fw, fh, ax, ay, fx, fy):
    """src colado no quadro com os pés em (ax, ay); fx/fy dão, para cada pixel do quadro, onde ler no src."""
    return cv2.remap(src, fx, fy, interpolation=cv2.INTER_NEAREST, borderMode=cv2.BORDER_CONSTANT, borderValue=(0, 0, 0, 0))


def make_frames(sprite, anims, kind='hero'):
    h, w = sprite.shape[:2]
    px, py = feet_x(sprite)
    fw = int(max(w * 1.35, h * 1.2)) // 2 * 2
    fh = int(h * 1.12)
    ax, ay = fw // 2, fh - 4
    X, Y = np.meshgrid(np.arange(fw, dtype=np.float32), np.arange(fh, dtype=np.float32))
    # coordenadas relativas aos pés: up = altura acima dos pés (0 nos pés, 1 no topo)
    up = np.clip((ay - Y) / h, 0, 1.2)
    base_fx = X - ax + px
    base_fy = Y - ay + py
    frames, names = [], {}

    def add(name, fx, fy, tint=None):
        f = warp(sprite, fw, fh, ax, ay, fx.astype(np.float32), fy.astype(np.float32))
        if tint is not None:
            f = f.astype(np.float32)
            f[..., :3] = f[..., :3] * tint[0] + np.array(tint[1], np.float32) * (1 - tint[0])
            f = np.clip(f, 0, 255).astype(np.uint8)
            f[f[..., 3] == 0] = 0
        names.setdefault(name, []).append(len(frames))
        frames.append(f)

    s = h / 150.0  # amplitudes em pixels da textura
    # descanso: o tronco sobe e desce (respira) e a barra da roupa balança, cada um no seu tempo
    for k in range(anims['idle']):
        p = 2 * math.pi * k / anims['idle']
        breathe = 2.2 * s * math.sin(p) * np.clip((up - 0.35) / 0.65, 0, 1) ** 1.2
        sway = 1.6 * s * math.sin(p + 1.3) * np.clip((0.45 - up) / 0.45, 0, 1) ** 2
        add('idle', base_fx - sway, base_fy + breathe)
    # andar: sobe e desce a cada passo, inclina para a frente, as pernas alternam (cisalhamento só embaixo)
    for k in range(anims['walk']):
        p = 2 * math.pi * k / anims['walk']
        bob = -abs(math.sin(p)) * 4 * s
        lean = 0.07 * (up * h)
        stride = 5 * s * math.sin(p) * np.clip((0.28 - up) / 0.28, 0, 1)
        add('walk', base_fx - lean - stride, base_fy - bob)
    # ataque: recua, avança com o corpo todo, segura e volta
    atk = [(-0.12, -5), (0.16, 9), (0.11, 7), (0.03, 2)]
    for lean_k, shift in atk[:anims['atk']]:
        add('atk', base_fx - lean_k * (up * h) - shift * s, base_fy)
    # conjurar: abaixa o tronco, ergue (estica para cima), inclina para trás e volta
    cast = [(3.0, 0.0), (-3.5, -0.05), (-4.0, -0.07), (-1.0, -0.02)]
    for dy, lean_k in cast[:anims['cast']]:
        lift = dy * s * np.clip((up - 0.25) / 0.75, 0, 1)
        add('cast', base_fx - lean_k * (up * h), base_fy + lift)
    # dano: tranco para trás, com clarão
    for k, (lean_k, shift) in enumerate([(-0.14, -6), (-0.08, -3)][:anims['hurt']]):
        add('hurt', base_fx - lean_k * (up * h) - shift * s, base_fy, tint=(0.82, (255, 210, 210)) if k == 0 else None)
    # derrota: gira sobre os pés e afunda; o último quadro escurece
    for k in range(anims['down']):
        t = (k + 1) / anims['down']
        tall = h > w * 0.9
        ang = math.radians((-88 if tall else -38) * t)
        sink = 6 * s * t
        ca, sa = math.cos(ang), math.sin(ang)
        # gira sobre os pés, desliza para o corpo caído ficar centrado na casa e sobe o que passaria do chão
        slide = (h * 0.45 if tall else w * 0.12) * t
        lift = (w * 0.42 if tall else h * 0.1) * t
        dx, dy = X - ax - slide, Y - ay - sink + lift
        sx = ca * dx + sa * dy
        sy = -sa * dx + ca * dy
        tint = (1 - 0.35 * t, (20, 12, 28)) if t > 0.5 else None
        add('down', sx + px, sy + py, tint=tint)
    return frames, names, (fw, fh, ax, ay)


def sheet_of(frames, cols=8):
    fh, fw = frames[0].shape[:2]
    rows = (len(frames) + cols - 1) // cols
    out = np.zeros((rows * fh, cols * fw, 4), np.uint8)
    for i, f in enumerate(frames):
        r, c = divmod(i, cols)
        out[r * fh:(r + 1) * fh, c * fw:(c + 1) * fw] = f
    return out


def legacy_names(names):
    """Os nomes antigos (idle0, walk1, atk0, hurt, down...) apontam para quadros da animação nova."""
    def at(k, i):
        lst = names[k]
        return lst[min(i, len(lst) - 1)]
    return {'idle0': at('idle', 0), 'idle1': at('idle', 2), 'walk0': at('walk', 1), 'walk1': at('walk', 4),
            'atk0': at('atk', 0), 'atk1': at('atk', 1), 'hurt': at('hurt', 0), 'down': names['down'][-1]}


def save_png(arr, rel):
    path = os.path.join(ASSETS, rel)
    os.makedirs(os.path.dirname(path), exist_ok=True)
    Image.fromarray(arr, 'RGBA').save(path, optimize=True)


def portrait(cut, head, size=64):
    h, w = cut.shape[:2]
    cx, cy = head[0] * w, head[1] * h
    half = 0.17 * h
    x0, y0 = int(cx - half), int(cy - half * 0.75)
    box = np.zeros((int(2 * half), int(2 * half), 4), np.uint8)
    sx0, sy0 = max(0, x0), max(0, y0)
    sx1, sy1 = min(w, x0 + box.shape[1]), min(h, y0 + box.shape[0])
    box[sy0 - y0:sy1 - y0, sx0 - x0:sx1 - x0] = cut[sy0:sy1, sx0:sx1]
    return downscale(box, size)


def emissive(ref, rect, size, floor=28):
    """Recorta um brilho da referência para desenhar em modo aditivo (o fundo escuro some)."""
    rgb = np.asarray(Image.open(os.path.join(REF, ref + '.webp')).convert('RGB')).astype(np.float32)
    H, W = rgb.shape[:2]
    x0, y0, x1, y1 = int(rect[0] * W), int(rect[1] * H), int(rect[2] * W), int(rect[3] * H)
    c = np.clip(rgb[y0:y1, x0:x1] - floor, 0, 255) * (255 / (255 - floor))
    lum = c.max(axis=2)
    alpha = np.clip((lum - 18) / 120, 0, 1)
    out = np.dstack([c, alpha * 255]).astype(np.uint8)
    s = size / max(out.shape[:2])
    out = cv2.resize(out, (max(1, round(out.shape[1] * s)), max(1, round(out.shape[0] * s))), interpolation=cv2.INTER_AREA)
    return out


FX = {
    # nome: (referência, retângulo em frações, tamanho)
    'fx_orbe_arcano': ('mago', (0.62, 0.05, 0.95, 0.30), 40),
    'fx_cruz_sagrada': ('healer', (0.62, 0.06, 0.92, 0.36), 40),
    'fx_halo_cajado': ('healer', (0.07, 0.01, 0.30, 0.20), 34),
    'fx_chama_espectral': ('necromante', (0.0, 0.02, 0.16, 0.16), 32),
    'fx_mao_espectral': ('necromante', (0.55, 0.06, 0.82, 0.36), 40),
    'fx_corte_sangue': ('assassino', (0.66, 0.30, 0.95, 0.52), 40),
    'fx_flecha_verde': ('arqueiro', (0.62, 0.26, 0.98, 0.36), 44),
    'fx_rastro_folhas': ('arqueiro', (0.66, 0.55, 0.96, 0.88), 40),
    'fx_brilho_espada': ('cavaleiro', (0.30, 0.55, 0.45, 0.92), 36),
}


def main():
    baked = {}
    for name, cfg in HEROES.items():
        cut = load_rgba(os.path.join(PROC, name + '.png'))
        sprite = clean_specks(downscale(cut, cfg['h']))
        frames, names, (fw, fh, ax, ay) = make_frames(sprite, HERO_ANIMS)
        rel = f'characters/{name}.png'
        save_png(sheet_of(frames), rel)
        variants = {}
        for look, hue in cfg['looks'].items():
            vfr = [recolor(f, cfg['cloth'], hue) for f in frames]
            save_png(sheet_of(vfr), f'characters/{name}_{look}.png')
            save_png(recolor(portrait(cut, cfg['head']), cfg['cloth'], hue), f'portraits/{name}_{look}.png')
            variants[look] = f'characters/{name}_{look}.png'
        scale = cfg['world'] / cfg['h']
        hx, hy = cfg['hand']
        sh, sw = sprite.shape[:2]
        px, _ = feet_x(sprite)
        baked[name] = {
            'file': rel, 'fw': fw, 'fh': fh, 'frames': len(frames), 'cols': 8, 'ax': ax, 'ay': ay,
            'scale': round(scale, 4), 'facing': cfg['facing'], 'anims': names, 'legacy': legacy_names(names),
            'fps': {'idle': 5, 'walk': 10, 'atk': 12, 'cast': 9, 'hurt': 10, 'down': 8},
            'shadow': {'w': round(sw * scale * 0.62, 1), 'h': round(sw * scale * 0.2, 1)},
            'hit': {'w': round(sw * scale * 0.55, 1), 'h': round(sh * scale * 0.9, 1)},
            'points': {
                'head': [round((cfg['head'][0] * sw - px) * scale, 1), round(-(1 - cfg['head'][1]) * sh * scale, 1)],
                'hand': [round((hx * sw - px) * scale, 1), round(-(1 - hy) * sh * scale, 1)],
                'chest': [0, round(-0.55 * sh * scale, 1)],
            },
            'height': round(sh * scale, 1), 'temporary': True, 'category': 'characters', 'looks': LOOK_LABELS[name],
        }
        for look, rel_v in variants.items():
            baked[f'{name}_{look}'] = {**baked[name], 'file': rel_v}
            baked[f'portrait_{name}_{look}'] = {'file': f'portraits/{name}_{look}.png', 'fw': 64, 'fh': 64, 'frames': 1, 'ax': 0, 'ay': 0, 'category': 'portraits'}
        prt = portrait(cut, cfg['head'])
        save_png(prt, f'portraits/{name}.png')
        baked['portrait_' + name] = {'file': f'portraits/{name}.png', 'fw': 64, 'fh': 64, 'frames': 1, 'ax': 0, 'ay': 0, 'category': 'portraits'}
        print(name, 'quadro', fw, 'x', fh, 'escala', round(scale, 3))
    for name, (ref, rect, size) in FX.items():
        img = emissive(ref, rect, size)
        rel = f'effects/{name}.png'
        save_png(img, rel)
        baked[name] = {'file': rel, 'fw': img.shape[1], 'fh': img.shape[0], 'frames': 1, 'ax': img.shape[1] // 2, 'ay': img.shape[0] // 2, 'blend': 'add', 'category': 'effects'}
    # monstros: lista em tools/refs/monsters.json (folha, índice, id, altura no mundo, direção natural)
    mons = json.load(open(os.path.join(os.path.dirname(__file__), 'monsters.json'), encoding='utf8'))
    for m in mons:
        cut = deshadow(load_rgba(os.path.join(PROC, m['sheet'], f"{m['index']:03d}.png")))
        ys = np.nonzero(cut[..., 3].any(axis=1))[0]; xs = np.nonzero(cut[..., 3].any(axis=0))[0]
        cut = cut[ys.min():ys.max() + 1, xs.min():xs.max() + 1]
        th = m.get('tex', max(24, min(cut.shape[0], int(m['world'] * 2))))
        sprite = clean_specks(downscale(cut, th))
        if m.get('flip'):
            sprite = sprite[:, ::-1].copy()
        frames, names, (fw, fh, ax, ay) = make_frames(sprite, MON_ANIMS, 'monster')
        cat = 'bosses' if m.get('boss') else 'monsters'
        rel = f"{cat}/{m['id']}.png"
        save_png(sheet_of(frames), rel)
        scale = m['world'] / th
        sh, sw = sprite.shape[:2]
        baked[m['id']] = {
            'file': rel, 'fw': fw, 'fh': fh, 'frames': len(frames), 'cols': 8, 'ax': ax, 'ay': ay,
            'scale': round(scale, 4), 'facing': -1, 'anims': names, 'legacy': legacy_names(names),
            'fps': {'idle': 4, 'walk': 9, 'atk': 11, 'cast': 8, 'hurt': 10, 'down': 8},
            'shadow': {'w': round(sw * scale * 0.7, 1), 'h': round(sw * scale * 0.22, 1)},
            'hit': {'w': round(sw * scale * 0.6, 1), 'h': round(sh * scale * 0.9, 1)},
            'points': {'head': [0, round(-0.85 * sh * scale, 1)], 'hand': [round(-0.35 * sw * scale, 1), round(-0.5 * sh * scale, 1)], 'chest': [0, round(-0.5 * sh * scale, 1)]},
            'height': round(sh * scale, 1), 'temporary': True, 'category': cat, 'source': f"{m['sheet']}#{m['index']:03d}",
        }
    with open(BAKED, 'w', encoding='utf8') as fh_:
        json.dump(baked, fh_, indent=1, ensure_ascii=False)
    print(len(baked), 'entradas em', BAKED)


if __name__ == '__main__':
    main()
