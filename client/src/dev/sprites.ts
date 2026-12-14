// Ferramenta de desenvolvimento: ver cada sprite do manifesto no tabuleiro e ajustar escala, âncora, altura,
// sombra, caixa de toque e direção. Os ajustes ficam no navegador (o jogo em modo dev já os aplica) e o botão
// "Copiar JSON" gera o trecho para art/sprite-tuning.json — o gen-sprites o aplica por cima do manifesto.
import { Application, Assets, Container, Graphics, Rectangle, Sprite, Texture, TextureStyle } from 'pixi.js'
import type { Meta } from '../game/scene.ts'

TextureStyle.defaultOptions.scaleMode = 'nearest'
export const TUNING_KEY = 'mds-sprite-tuning'
type Tune = Partial<Pick<Meta, 'scale' | 'ax' | 'ay' | 'height' | 'shadow' | 'hit' | 'facing'>>

const base = import.meta.env.BASE_URL + 'assets/'
const manifest = await (await fetch(base + 'manifest.json')).json()
const meta: Record<string, Meta> = manifest.sprites
const tuning: Record<string, Tune> = JSON.parse(localStorage.getItem(TUNING_KEY) ?? '{}')
const eff = (n: string): Meta => ({ ...meta[n], ...tuning[n] }) as Meta

const app = new Application()
const stageEl = document.getElementById('stage')!
await app.init({ resizeTo: stageEl, background: 0x150d21, antialias: false, resolution: Math.min(devicePixelRatio, 2), autoDensity: true, roundPixels: true })
stageEl.prepend(app.canvas)
const world = new Container()
app.stage.addChild(world)

const tex: Record<string, Texture[]> = {}
async function load(n: string) {
  if (tex[n]) return tex[n]
  const m = meta[n]
  const t = (await Assets.load(base + m.file)) as Texture
  const cols = m.cols ?? m.frames
  tex[n] = Array.from({ length: m.frames }, (_, i) => new Texture({ source: t.source, frame: new Rectangle((i % cols) * m.fw, Math.floor(i / cols) * m.fh, m.fw, m.fh) }))
  return tex[n]
}

// chão: três losangos do tabuleiro (32×20) e, ao lado, a silhueta antiga de 32×44 para comparar a escala
const floor = new Graphics()
for (const [cx, cy] of [[0, 0], [-16, -10], [16, -10], [-16, 10], [16, 10], [0, 20], [0, -20]])
  floor.poly([cx, cy - 10, cx + 16, cy, cx, cy + 10, cx - 16, cy]).fill(0x2a2238).stroke({ color: 0x3d3352, width: 1 })
world.addChild(floor)
const ref = new Graphics().rect(30, -44, 32, 44).stroke({ color: 0x55476e, width: 1 })
world.addChild(ref)
const shadow = new Graphics()
const body = new Sprite()
const overlay = new Graphics()
world.addChild(shadow, body, overlay)

let cur = Object.keys(meta).find((k) => meta[k].anims) ?? Object.keys(meta)[0]
let anim = 'idle'
let started = performance.now()
let showBoxes = true

function layout() {
  const z = Math.max(2, Math.floor(Math.min(app.screen.width / 140, app.screen.height / 120)))
  world.scale.set(z)
  world.position.set(Math.round(app.screen.width / 2), Math.round(app.screen.height * 0.68))
}
addEventListener('resize', layout)

function draw() {
  const m = eff(cur)
  const k = m.scale ?? 1
  body.anchor.set(m.ax / m.fw, m.ay / m.fh)
  body.scale.set(k * (m.facing ?? 1), k)
  body.y = m.anims ? 1 : 3
  shadow.clear()
  const sw = m.shadow?.w ?? 16, sh = m.shadow?.h ?? 5
  shadow.ellipse(0, 1, sw / 2, sh / 2).fill({ color: 0x05020a, alpha: 0.45 })
  overlay.clear()
  if (!showBoxes) return
  const h = m.height ?? m.ay
  overlay.moveTo(-14, -h).lineTo(14, -h).stroke({ color: 0xe0b252, width: 0.5 })
  if (m.hit) overlay.rect(-m.hit.w / 2, -m.hit.h, m.hit.w, m.hit.h).stroke({ color: 0x5bd1ff, width: 0.5 })
  overlay.circle(0, 0, 1).fill(0xff4d6d)
  // pontos de efeito: deslocamento no mundo a partir do pé, com o sprite virado para a direita
  for (const [, [px, py]] of Object.entries(m.points ?? {})) overlay.circle(px * (m.facing ?? 1), py, 1).fill(0x7dffa5)
}

app.ticker.add(() => {
  const m = eff(cur)
  const t = tex[cur]
  if (!t) return
  const list = m.anims?.[anim] ?? [Math.floor((performance.now() - started) / 500) % m.frames]
  const fps = m.fps?.[anim] ?? 6
  const i = Math.floor((performance.now() - started) / (1000 / fps))
  const loop = anim === 'idle' || anim === 'walk' || !m.anims
  body.texture = t[list[loop ? i % list.length : Math.min(i, list.length - 1)]]
})

const side = document.getElementById('side')!
const animsEl = document.getElementById('anims')!
function slider(label: string, value: number, min: number, max: number, step: number, set: (v: number) => void) {
  const l = document.createElement('label')
  l.innerHTML = `<span>${label}</span><input type="range" min="${min}" max="${max}" step="${step}" value="${value}"><output>${value}</output>`
  const inp = l.querySelector('input')!, out = l.querySelector('output')!
  inp.oninput = () => { const v = Number(inp.value); out.textContent = String(v); set(v); save(); draw() }
  return l
}
function save() { localStorage.setItem(TUNING_KEY, JSON.stringify(tuning)); renderJson() }
const tuneOf = () => (tuning[cur] ??= {})
function renderJson() {
  const pre = side.querySelector('pre')
  if (pre) pre.textContent = JSON.stringify(tuning, null, 1)
}

async function select(n: string) {
  cur = n
  await load(n)
  const m = eff(n)
  anim = m.anims ? 'idle' : 'idle'
  started = performance.now()
  for (const b of document.querySelectorAll('#list button')) b.classList.toggle('on', (b as HTMLElement).dataset.n === n)
  animsEl.replaceChildren(...Object.keys(m.anims ?? { quadros: [] }).map((a) => {
    const b = document.createElement('button')
    b.textContent = a
    b.className = a === anim ? 'on' : ''
    b.onclick = () => { anim = a; started = performance.now(); for (const x of animsEl.children) x.classList.toggle('on', x === b) }
    return b
  }))
  side.innerHTML = `<h3 style="margin:0">${n}</h3>
    <p class="hint">${m.file} · ${m.fw}×${m.fh} · ${m.frames} quadros${m.temporary ? ' · <b style="color:#e0b252">animação provisória</b>' : ''}${(m as Meta & { source?: string }).source ? ' · origem ' + (m as Meta & { source?: string }).source : ''}</p>`
  const t = tuneOf
  side.append(
    slider('escala', m.scale ?? 1, 0.1, 2, 0.01, (v) => { t().scale = v }),
    slider('âncora x', m.ax, 0, m.fw, 1, (v) => { t().ax = v }),
    slider('âncora y', m.ay, 0, m.fh, 1, (v) => { t().ay = v }),
    slider('altura', Math.round(m.height ?? m.ay), 10, 120, 1, (v) => { t().height = v }),
    slider('sombra L', m.shadow?.w ?? 16, 4, 80, 1, (v) => { t().shadow = { w: v, h: eff(cur).shadow?.h ?? 5 } }),
    slider('sombra A', m.shadow?.h ?? 5, 2, 30, 1, (v) => { t().shadow = { w: eff(cur).shadow?.w ?? 16, h: v } }),
    slider('toque L', m.hit?.w ?? 18, 6, 80, 1, (v) => { t().hit = { w: v, h: eff(cur).hit?.h ?? 40 } }),
    slider('toque A', m.hit?.h ?? 40, 6, 120, 1, (v) => { t().hit = { w: eff(cur).hit?.w ?? 18, h: v } }),
  )
  const row = document.createElement('p')
  const btn = (txt: string, fn: () => void) => { const b = document.createElement('button'); b.textContent = txt; b.onclick = fn; row.append(b, ' '); return b }
  btn('Virar', () => { t().facing = ((eff(cur).facing ?? 1) * -1) as 1 | -1; save(); draw() })
  btn('Caixas', () => { showBoxes = !showBoxes; draw() })
  btn('Desfazer este', () => { delete tuning[cur]; save(); select(cur) })
  btn('Copiar JSON', () => navigator.clipboard.writeText(JSON.stringify(tuning, null, 1)))
  side.append(row, Object.assign(document.createElement('p'), { className: 'hint', textContent: 'Linha dourada: topo usado pela barra de vida. Azul: área de toque. Vermelho: pé (âncora). Verde: pontos de efeito. Retângulo cinza: altura dos sprites antigos (32×44). Cole o JSON em art/sprite-tuning.json e rode npm run sprites.' }), document.createElement('pre'))
  renderJson()
  draw()
}

const listEl = document.getElementById('list')!
function renderList(q = '') {
  for (const el of [...listEl.querySelectorAll('h4,button')]) el.remove()
  const groups: Record<string, string[]> = {}
  for (const n of Object.keys(meta).sort()) if (n.includes(q)) (groups[meta[n].category ?? 'outros'] ??= []).push(n)
  for (const [g, names] of Object.entries(groups)) {
    listEl.append(Object.assign(document.createElement('h4'), { textContent: `${g} (${names.length})` }))
    for (const n of names) {
      const b = document.createElement('button')
      b.dataset.n = n
      b.innerHTML = n + (meta[n].temporary ? ' <span class="tmp">provisório</span>' : '')
      b.onclick = () => select(n)
      listEl.append(b)
    }
  }
}
;(document.getElementById('q') as HTMLInputElement).oninput = (e) => renderList((e.target as HTMLInputElement).value)
renderList()
layout()
await select(new URLSearchParams(location.search).get('s') ?? cur)
