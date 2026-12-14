// Gera uma folha ampliada para inspeção visual: node tools/preview.ts <saida.png>
import { writeFileSync } from 'node:fs'
import { Pix } from './pix.ts'
import { mage, warrior, skeleton, portrait, POSES } from './art-chars.ts'
const S = 6
const rows = [POSES.map((p) => mage(p)), POSES.map((p) => warrior(p)), POSES.map((p) => skeleton(p)), [portrait(), mage('idle0', 'guest')]]
const W = 34 * 8 * S, H = rows.length * 46 * S
const out = new Pix(W, H)
out.rect(0, 0, W, H, '#3a3546')
rows.forEach((r, ri) => r.forEach((f, ci) => {
  for (let y = 0; y < f.h; y++) for (let x = 0; x < f.w; x++) { const c = f.get(x, y); if (c[3]) out.rect(ci * 34 * S + x * S, ri * 46 * S + y * S, S, S, c) }
}))
writeFileSync(process.argv[2], out.png())
