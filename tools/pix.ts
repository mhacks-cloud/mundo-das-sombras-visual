// Mini rasterizador de pixel art + codificador PNG (sem dependências).
import { deflateSync } from 'node:zlib'

export type RGBA = [number, number, number, number]
export type Color = string | RGBA | null

export function rgba(c: Color, alpha?: number): RGBA | null {
  if (c === null) return null
  if (Array.isArray(c)) return alpha === undefined ? c : [c[0], c[1], c[2], alpha]
  const h = c.replace('#', '')
  const n = parseInt(h.slice(0, 6), 16)
  const a = h.length === 8 ? parseInt(h.slice(6, 8), 16) : 255
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255, alpha ?? a]
}

export function mix(a: string, b: string, t: number): string {
  const A = rgba(a)!, B = rgba(b)!
  const m = (i: number) => Math.round(A[i] + (B[i] - A[i]) * t)
  return '#' + [m(0), m(1), m(2)].map((v) => v.toString(16).padStart(2, '0')).join('')
}

export function rng(seed: number) {
  let s = seed >>> 0
  return () => {
    s = (s + 0x6d2b79f5) >>> 0
    let t = s
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
export const hash2 = (x: number, y: number, s = 0) => {
  let h = (x * 374761393 + y * 668265263 + s * 2147483647) | 0
  h = Math.imul(h ^ (h >>> 13), 1274126177)
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296
}

export class Pix {
  w: number
  h: number
  d: Uint8ClampedArray
  constructor(w: number, h: number) {
    this.w = w
    this.h = h
    this.d = new Uint8ClampedArray(w * h * 4)
  }
  inside(x: number, y: number) {
    return x >= 0 && y >= 0 && x < this.w && y < this.h
  }
  get(x: number, y: number): RGBA {
    if (!this.inside(x, y)) return [0, 0, 0, 0]
    const i = (y * this.w + x) * 4
    return [this.d[i], this.d[i + 1], this.d[i + 2], this.d[i + 3]]
  }
  alpha(x: number, y: number) {
    return this.inside(x, y) ? this.d[(y * this.w + x) * 4 + 3] : 0
  }
  set(x: number, y: number, c: Color, alpha?: number) {
    x = Math.round(x)
    y = Math.round(y)
    if (!this.inside(x, y)) return
    const v = rgba(c, alpha)
    const i = (y * this.w + x) * 4
    if (!v) {
      this.d[i + 3] = 0
      return
    }
    if (v[3] >= 255 || this.d[i + 3] === 0) {
      this.d[i] = v[0]; this.d[i + 1] = v[1]; this.d[i + 2] = v[2]; this.d[i + 3] = v[3]
      return
    }
    const a = v[3] / 255
    const ba = this.d[i + 3] / 255
    const oa = a + ba * (1 - a)
    for (let k = 0; k < 3; k++) this.d[i + k] = (v[k] * a + this.d[i + k] * ba * (1 - a)) / oa
    this.d[i + 3] = oa * 255
  }
  rect(x: number, y: number, w: number, h: number, c: Color) {
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) this.set(x + i, y + j, c)
  }
  hline(x0: number, x1: number, y: number, c: Color) {
    for (let x = Math.min(x0, x1); x <= Math.max(x0, x1); x++) this.set(x, y, c)
  }
  vline(x: number, y0: number, y1: number, c: Color) {
    for (let y = Math.min(y0, y1); y <= Math.max(y0, y1); y++) this.set(x, y, c)
  }
  line(x0: number, y0: number, x1: number, y1: number, c: Color) {
    x0 = Math.round(x0); y0 = Math.round(y0); x1 = Math.round(x1); y1 = Math.round(y1)
    const dx = Math.abs(x1 - x0), dy = -Math.abs(y1 - y0)
    const sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1
    let err = dx + dy
    for (;;) {
      this.set(x0, y0, c)
      if (x0 === x1 && y0 === y1) break
      const e2 = 2 * err
      if (e2 >= dy) { err += dy; x0 += sx }
      if (e2 <= dx) { err += dx; y0 += sy }
    }
  }
  ellipse(cx: number, cy: number, rx: number, ry: number, c: Color, pred?: (x: number, y: number) => boolean) {
    for (let y = Math.floor(cy - ry - 1); y <= Math.ceil(cy + ry + 1); y++)
      for (let x = Math.floor(cx - rx - 1); x <= Math.ceil(cx + rx + 1); x++) {
        const dx = (x + 0.5 - cx) / rx, dy = (y + 0.5 - cy) / ry
        if (dx * dx + dy * dy <= 1 && (!pred || pred(x, y))) this.set(x, y, c)
      }
  }
  poly(pts: [number, number][], c: Color, pred?: (x: number, y: number) => boolean) {
    const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1])
    for (let y = Math.floor(Math.min(...ys)); y <= Math.ceil(Math.max(...ys)); y++)
      for (let x = Math.floor(Math.min(...xs)); x <= Math.ceil(Math.max(...xs)); x++) {
        if (pointInPoly(x + 0.5, y + 0.5, pts) && (!pred || pred(x, y))) this.set(x, y, c)
      }
  }
  // contorno escuro: pinta pixels transparentes vizinhos de pixels opacos
  outline(c: Color, diag = false, minAlpha = 200) {
    const mark: number[] = []
    for (let y = 0; y < this.h; y++)
      for (let x = 0; x < this.w; x++) {
        if (this.alpha(x, y) > 0) continue
        const n = [[1, 0], [-1, 0], [0, 1], [0, -1]]
        if (diag) n.push([1, 1], [-1, -1], [1, -1], [-1, 1])
        if (n.some(([dx, dy]) => this.alpha(x + dx, y + dy) >= minAlpha)) mark.push(x, y)
      }
    for (let i = 0; i < mark.length; i += 2) this.set(mark[i], mark[i + 1], c)
  }
  blit(src: Pix, dx: number, dy: number, flip = false) {
    for (let y = 0; y < src.h; y++)
      for (let x = 0; x < src.w; x++) {
        const v = src.get(flip ? src.w - 1 - x : x, y)
        if (v[3] > 0) this.set(dx + x, dy + y, v)
      }
  }
  map(fn: (x: number, y: number, c: RGBA) => Color | undefined) {
    for (let y = 0; y < this.h; y++)
      for (let x = 0; x < this.w; x++) {
        const c = this.get(x, y)
        if (c[3] === 0) continue
        const r = fn(x, y, c)
        if (r !== undefined) {
          const i = (y * this.w + x) * 4
          const v = rgba(r)
          if (!v) this.d[i + 3] = 0
          else { this.d[i] = v[0]; this.d[i + 1] = v[1]; this.d[i + 2] = v[2]; this.d[i + 3] = v[3] }
        }
      }
  }
  png(): Buffer {
    return encodePNG(this.w, this.h, this.d)
  }
}

export function pointInPoly(x: number, y: number, pts: [number, number][]) {
  let ins = false
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [xi, yi] = pts[i], [xj, yj] = pts[j]
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) ins = !ins
  }
  return ins
}

export function strip(frames: Pix[]): Pix {
  const w = frames[0].w, h = frames[0].h
  const out = new Pix(w * frames.length, h)
  frames.forEach((f, i) => out.blit(f, i * w, 0))
  return out
}

const CRC = (() => {
  const t = new Uint32Array(256)
  for (let n = 0; n < 256; n++) {
    let c = n
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    t[n] = c >>> 0
  }
  return t
})()
function crc32(buf: Uint8Array) {
  let c = 0xffffffff
  for (let i = 0; i < buf.length; i++) c = CRC[(c ^ buf[i]) & 0xff] ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}
function chunk(type: string, data: Uint8Array) {
  const len = Buffer.alloc(4)
  len.writeUInt32BE(data.length)
  const td = Buffer.concat([Buffer.from(type, 'ascii'), Buffer.from(data)])
  const crc = Buffer.alloc(4)
  crc.writeUInt32BE(crc32(td))
  return Buffer.concat([len, td, crc])
}
export function encodePNG(w: number, h: number, rgbaData: Uint8ClampedArray): Buffer {
  const raw = Buffer.alloc((w * 4 + 1) * h)
  for (let y = 0; y < h; y++) {
    raw[y * (w * 4 + 1)] = 0
    Buffer.from(rgbaData.buffer, rgbaData.byteOffset + y * w * 4, w * 4).copy(raw, y * (w * 4 + 1) + 1)
  }
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(w, 0)
  ihdr.writeUInt32BE(h, 4)
  ihdr[8] = 8; ihdr[9] = 6; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', new Uint8Array(0)),
  ])
}
