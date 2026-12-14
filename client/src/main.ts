import './styles.css'
import { Scene, type Actor } from './game/scene.ts'
import { connect, type Transport, type ServerMsg } from './net/transport.ts'
import {
  SPELLS, ITEMS, REGIONS, REGION_ORDER, ENEMIES, CLASSES, LOOKS, SLOTS, SLOT_NAMES, SHOP_ITEMS, PREPARED_SLOTS,
  xpToNext, effectiveStats, statsWith, regionDrops, patrolKey, regionName, sellPrice,
  type Character, type SpellId, type RegionId, type Slot, type Look, type Classe, type Tutorial,
} from '../../shared/data.ts'
import type { RoomState, ChatMsg, Reward, PatrolSummary, ClientMsg, HeroCard } from '../../shared/hub.ts'
import {
  current, reachable, pathTo, evaluate, rangeCells, areaCells, unitAt, key, dist, foesOf, previewDamage, guarded, encounterFor,
  type Battle, type Unit, type XY, type Ev,
} from '../../shared/rules.ts'
import { N } from '../../shared/layout.ts'
import { MAPS, NPCS, SPOTS, GATE_CELLS, VILA_SPAWN, VILA_RETURN, standable, type Npc } from '../../shared/maps.ts'

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T
const ASSET = import.meta.env.BASE_URL + 'assets/'
const params = new URLSearchParams(location.search)
const profile = params.get('perfil') ?? ''
const TOKEN_KEY = 'mds:token' + (profile ? ':' + profile : '')
let inviteCode = params.get('sala')
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!)
const store = {
  get(k: string) { try { return localStorage.getItem(k) } catch { return null } },
  set(k: string, v: string) { try { localStorage.setItem(k, v) } catch { /* sem armazenamento */ } },
}
const VILA = MAPS.vila

type Panel = null | 'sheet' | 'chat' | 'result' | 'patrol' | 'name' | 'shop' | 'hunts' | 'talk'
interface Sel { spell: SpellId | null; item: string | null; target: XY | null; showRange: boolean; move: { x: number; y: number; path: XY[] } | null; markMode: boolean }
const st = {
  mode: 'boot' as 'boot' | 'select' | 'village' | 'battle',
  heroes: [] as HeroCard[],
  heroId: '',
  card: '', // personagem destacado na seleção
  creating: false,
  newLook: 'violeta' as Look,
  room: null as RoomState | null,
  me: '',
  char: null as Character | null,
  coop: false,
  sel: { spell: 'tempestade', item: null, target: null, showRange: false, move: null, markMode: false } as Sel,
  turnKey: '',
  dismissed: '',
  panel: null as Panel,
  tab: 'ficha' as 'ficha' | 'mochila' | 'grimorio',
  bagSel: null as string | null,
  slotSel: null as Slot | null,
  shopTab: 'buy' as 'buy' | 'sell',
  qty: {} as Record<string, number>,
  hunt: null as RegionId | null,
  dropOpen: '' as string,
  chatSeen: 0,
  askedName: false,
  reselect: false,
  patrolShown: null as PatrolSummary | null,
}
const vil = { pos: VILA_SPAWN as XY, hero: null as Actor | null, token: 0, walking: false, queued: null as XY | null }

const scene = new Scene()
let net: Transport
let chain = Promise.resolve()
let backlog = 0

// ------------------------------------------------------------------ início
async function main() {
  await scene.init($('board'))
  scene.onTap = (c) => (st.mode === 'village' ? villageTap(c) : onTap(c))
  scene.onLongPress = (c) => { if (st.mode === 'battle' && st.room?.kind === 'coop') { send({ t: 'mark', x: c[0], y: c[1] }); toast('Casa marcada para o parceiro') } }
  scene.onEvent = onEvent
  bindUI()
  net = await connect(() => ({ t: 'hello', token: store.get(TOKEN_KEY) ?? undefined, room: inviteCode ?? undefined }))
  net.onMessage = onMessage
  net.onStatus = (s) => {
    const el = $('net')
    el.hidden = s === 'open'
    el.textContent = s === 'closed' ? 'reconectando…' : 'conectando…'
  }
  if (net.mode === 'offline') {
    const el = $('net')
    el.hidden = false
    el.textContent = 'prévia offline · cooperativo precisa do servidor'
    setTimeout(() => (el.hidden = true), 6000)
  }
  window.addEventListener('resize', () => { scene.layout(); positionTip(); sidePanel() })
  document.addEventListener('keydown', onKey)
}

function send(m: ClientMsg) { net?.send(m) }

function onMessage(m: ServerMsg) {
  if (m.t === 'welcome') {
    store.set(TOKEN_KEY, m.token)
    st.heroes = m.heroes
    st.coop = m.coop
    // reconexão: volta direto para o herói que estava em jogo
    if (st.heroId && st.heroes.some((h) => h.id === st.heroId)) { st.reselect = true; send({ t: 'select', hero: st.heroId }) }
    else showSelect()
  } else if (m.t === 'heroes') {
    st.heroes = m.heroes
    // herói recém-criado: o servidor já manda a ficha e a vila em seguida (“Começar aventura”)
    if (m.created) { st.card = m.created; st.heroId = m.created; st.creating = false; return }
    showSelect()
  } else if (m.t === 'char') {
    if (m.hero) { st.heroId = m.hero; st.me = m.hero }
    st.char = m.character
    renderCard()
    renderTutorial()
    if (st.mode === 'battle') render()
    if (st.panel === 'sheet') openSheet(st.tab)
    if (st.panel === 'shop') openShop()
  } else if (m.t === 'village') {
    enterVillage(m.at, m.patrol)
  } else if (m.t === 'room') {
    if (st.mode !== 'battle') enterBattle()
    enqueue(m.room, m.events ?? [])
  } else if (m.t === 'trade') {
    const it = ITEMS[m.item]
    toast(m.op === 'buy' ? `Comprou ${it.name}${m.qty > 1 ? ' ×' + m.qty : ''} · saldo ${m.gold} de ouro` : `Vendeu ${it.name}${m.qty > 1 ? ' ×' + m.qty : ''} · saldo ${m.gold} de ouro`)
    st.qty[m.item] = 1
  } else if (m.t === 'report') {
    if (m.patrol) openPatrolSummary(m.patrol)
    else if (m.result) openResult(m.result, m.region)
    else toast('Nenhuma caçada registrada ainda.')
  } else if (m.t === 'error') {
    toast(m.msg, true)
  } else if (m.t === 'notice') {
    toast(m.msg)
  }
}

// ------------------------------------------------------------------ seleção de personagem
const portraitOf = (look: Look | undefined) => ASSET + (LOOKS[look ?? 'violeta']?.portrait ?? 'portrait') + '.png'
function showSelect() {
  st.mode = 'select'
  document.body.className = 'mode-select'
  closePanel(false)
  if (!st.heroes.some((h) => h.id === st.card)) st.card = st.heroes.find((h) => h.battle)?.id ?? st.heroes[0]?.id ?? ''
  const empty = !st.heroes.length
  if (empty) st.creating = true
  renderTutorial()
  const el = $('select')
  el.hidden = false
  const list = st.heroes.map((h) => `
    <button class="hero-card ${h.id === st.card && !st.creating ? 'on' : ''}" data-hero="${h.id}">
      <img alt="" src="${portraitOf(h.look)}"><span class="grow"><b>${esc(h.name)}</b><small>${CLASSES[h.classe]?.name ?? h.classe} · Nível ${h.level}</small>
      ${h.battle ? `<em class="live">${h.battle.patrol ? 'patrulhando' : 'em batalha'} · ${esc(REGIONS[h.battle.region]?.name ?? '')}</em>` : ''}</span>
    </button>`).join('')
  let detail = ''
  if (st.creating) {
    detail = `<div class="pv create"><h2>${empty ? 'Seu primeiro herói' : 'Novo personagem'}</h2>
      ${empty ? '<p>A Vila do Sino precisa de alguém para descer à Cripta. Dê um nome ao seu herói.</p>' : ''}
      <label>Nome<input id="newName" maxlength="16" placeholder="Nome do herói" autocomplete="off"></label>
      <h3>Classe</h3>
      ${(Object.keys(CLASSES) as Classe[]).map((id) => `<div class="row class-pick on"><span class="class-art" data-sprite="${LOOKS[st.newLook].sprite}"></span><div class="grow"><b>${CLASSES[id].name}</b><small>${esc(CLASS_PITCH[id])}</small></div></div>`).join('')}
      <h3>Aparência</h3><div class="looks">${(Object.keys(LOOKS) as Look[]).map((l) => `<button class="look ${st.newLook === l ? 'on' : ''}" data-look="${l}"><span data-sprite="${LOOKS[l].sprite}"></span><small>${LOOKS[l].name}</small></button>`).join('')}</div>
      <p class="muted">Começa no nível 1, com cajado, túnica, 2 Poções de Vida e 60 de ouro.</p>
      <div class="btns">${empty ? '' : '<button class="btn alt" data-sel="cancel">Voltar</button>'}<button class="btn big" data-sel="create">Começar aventura</button></div></div>`
  } else {
    const h = st.heroes.find((x) => x.id === st.card)
    if (h) detail = `<div class="pv"><div class="pv-art"><span data-sprite="${LOOKS[h.look]?.sprite ?? 'mage'}" data-scale="4"></span></div>
      <h2>${esc(h.name)}</h2><p>${CLASSES[h.classe]?.name ?? h.classe} · Nível ${h.level} · ${h.gold} de ouro</p>
      ${h.battle ? `<p class="live">${h.battle.patrol ? 'Patrulha em andamento' : 'Batalha em andamento'} em ${esc(REGIONS[h.battle.region]?.name ?? '')}.</p>` : `<p>${h.tutorial ? 'Aventura começando: ' + esc(TUTORIAL_GOAL[h.tutorial]) + '.' : 'Está na Vila do Sino.'}</p>`}
      ${inviteCode ? `<p class="live">Convite para a sala ${esc(inviteCode)}: este herói entra com a própria ficha.</p>` : ''}
      <div class="btns"><button class="btn big" data-sel="enter">${inviteCode ? 'Entrar na sala' : h.battle ? 'Retomar batalha' : h.tutorial ? 'Retomar aventura' : 'Entrar no mundo'}</button></div></div>`
  }
  el.innerHTML = `<div class="sel-wrap${empty ? ' first' : ''}"><header class="sel-hdr"><div class="kicker"><span>MUNDO DAS SOMBRAS</span><i class="rule"></i></div><h1>${empty ? 'Criar personagem' : 'Seus personagens'}</h1></header>
    <div class="sel-body"><div class="hero-list"${empty ? ' hidden' : ''}>${list}<button class="hero-card new ${st.creating ? 'on' : ''}" data-sel="new"><span class="plus">+</span><span class="grow"><b>Criar personagem</b><small>Novo herói nesta conta</small></span></button></div>${detail}</div></div>`
  for (const s of el.querySelectorAll<HTMLElement>('[data-sprite]')) s.appendChild(scene.still(s.dataset.sprite!, 'idle0', Number(s.dataset.scale ?? 2)))
  ;($('newName') as HTMLInputElement | null)?.focus()
}
function bindSelect() {
  $('select').addEventListener('click', (e) => {
    const t = e.target as HTMLElement
    const hero = t.closest<HTMLElement>('[data-hero]')
    if (hero) { st.card = hero.dataset.hero!; st.creating = false; return showSelect() }
    const look = t.closest<HTMLElement>('[data-look]')
    if (look) { st.newLook = look.dataset.look as Look; const n = ($('newName') as HTMLInputElement).value; showSelect(); ($('newName') as HTMLInputElement).value = n; return }
    const a = t.closest<HTMLElement>('[data-sel]')?.dataset.sel
    if (a === 'new') { st.creating = true; return showSelect() }
    if (a === 'cancel') { st.creating = false; return showSelect() }
    if (a === 'create') return createHero()
    if (a === 'enter' && st.card) {
      st.heroId = st.card
      send({ t: 'select', hero: st.card, room: inviteCode ?? undefined })
      if (inviteCode) { inviteCode = null; const u = new URL(location.href); u.searchParams.delete('sala'); history.replaceState(null, '', u) }
    }
  })
  $('select').addEventListener('keydown', (e) => { if (e.key === 'Enter' && (e.target as HTMLElement).id === 'newName') createHero() })
}
function createHero() {
  const name = ($('newName') as HTMLInputElement).value.trim()
  if (name.length < 2) return toast('Escolha um nome com pelo menos 2 letras', true)
  send({ t: 'create', name, classe: 'mago' as Classe, look: st.newLook })
}

// ------------------------------------------------------------------ tutorial (etapa salva por personagem no servidor)
type Step = NonNullable<Tutorial>
const CLASS_PITCH: Record<Classe, string> = {
  mago: 'Luta de longe: raios em área acertam vários inimigos de uma vez e escudos protegem os aliados. Fica atrás da linha de frente.',
}
const CLASS_TIP: Record<Classe, { cast: string; move: string }> = {
  mago: {
    cast: 'Toque no esqueleto para escolher o alvo e depois em Conjurar.',
    move: 'Os esqueletos ainda estão longe. Toque numa casa à frente para andar e confirme em Mover. Fique atrás da Lia.',
  },
}
const TUTORIAL_GOAL: Record<Step, string> = { portao: 'vá até o portão de caçadas', caca: 'vença a primeira caça na Cripta do Sino', odete: 'visite a Banca da Odete' }
const ODETE_CELLS: XY[] = [[7, 2], [8, 3]] // casas livres em frente à banca
const tut = { battleTipDone: false, battleId: '', shopIntro: false }
const npcActors = new Map<string, Actor>()
const tutStep = (): Tutorial => st.char?.tutorial ?? null

function liaLine(step: Step) {
  const name = st.char?.name ?? 'herói'
  if (step === 'portao') return `Chegou em boa hora, ${name}. Tem esqueletos rondando a ponte da Cripta. Vem comigo até o portão.`
  if (step === 'caca') return 'No portão você escolhe a caçada. Comece pela Cripta do Sino: toque no portão ou em Caçadas.'
  return 'Boa! A banca de toldo listrado é da Odete. Ela compra o que você encontrou e vende suprimentos para a próxima saída.'
}

// dica de combate conforme a classe e a posição do herói; some assim que ele ataca
function battleTip(): { text: string; cast: boolean } | null {
  const b = battle(), me = mine()
  if (!b || !me || b.status !== 'active' || tut.battleTipDone || !isMyTurn()) return null
  const tips = CLASS_TIP[st.char?.classe ?? 'mago']
  if (st.sel.move) return { text: 'Toque de novo na casa marcada, ou em Mover, para andar até lá.', cast: false }
  const aimed = !!st.sel.spell && !!st.sel.target && evaluate(b, me, st.sel.spell, st.sel.target[0], st.sel.target[1]).ok
  const canHit = [...me.spells, me.basic].some((sp) => foesOf(b, me).some((f) => evaluate(b, me, sp, f.x, f.y).ok))
  if (aimed || canHit) return { text: tips.cast, cast: aimed }
  if (!b.moved) return { text: tips.move, cast: false }
  return { text: 'Nenhum esqueleto ao alcance agora. Toque em “passar turno”: a Lia segura a ponte.', cast: false }
}

function renderTutorial() {
  const step = st.mode === 'select' ? null : tutStep()
  let goal = '', text = '', pulse = false
  if (step && st.mode === 'village') {
    goal = 'Objetivo: ' + (step === 'caca' ? 'abra as Caçadas no portão' : TUTORIAL_GOAL[step])
    text = liaLine(step)
  } else if (step === 'caca' && st.mode === 'battle' && st.room?.kind === 'solo' && st.room.region === 'cripta') {
    const b = battle()
    if (b && b.id !== tut.battleId) { tut.battleId = b.id; tut.battleTipDone = false }
    const tip = battleTip()
    if (tip) { goal = 'Primeira caça'; text = tip.text; pulse = tip.cast }
  }
  $('coach').hidden = !text
  $('chat').hidden = !!text
  if (text) {
    $('coachGoal').textContent = goal
    $('coachText').textContent = text
    const art = st.mode === 'village' ? 'warrior' : LOOKS[st.char?.look ?? 'violeta']?.sprite ?? 'mage'
    const box = $('coachArt')
    if (box.dataset.sprite !== art) { box.dataset.sprite = art; box.replaceChildren(scene.still(art, 'idle0', 1)) }
  }
  $('confirm').classList.toggle('pulse', pulse)
  $('vhunt').classList.toggle('pulse', st.mode === 'village' && (step === 'portao' || step === 'caca'))
  $('vshop').classList.toggle('pulse', st.mode === 'village' && step === 'odete')
  if (st.mode === 'village') villageBeacon()
}

function villageBeacon() {
  const step = tutStep()
  if (step === 'portao' || step === 'caca') scene.setBeacon(GATE_CELLS, [6.5, 0])
  else if (step === 'odete') scene.setBeacon(ODETE_CELLS, [8, 2]) // seta dourada sobre a Odete
  else scene.setBeacon([])
  // durante o tutorial só o destino da vez fica marcado; depois, os NPCs de serviço voltam a ter a seta
  for (const [id, a] of npcActors) if (a.marker) a.marker.visible = !step && id !== 'lia'
}

// ------------------------------------------------------------------ vila
function enterVillage(at: 'spawn' | 'gate', patrol: PatrolSummary | null) {
  const keepPos = st.reselect && st.mode === 'village'
  st.reselect = false
  st.mode = 'village'
  st.room = null
  document.body.className = 'mode-village'
  $('select').hidden = true
  if (st.panel !== 'sheet' && st.panel !== 'shop' && st.panel !== 'hunts') closePanel(false)
  scene.setHighlights({})
  hideTip()
  scene.setMap('vila')
  scene.clearUnits()
  npcActors.clear()
  for (const n of NPCS) npcActors.set(n.id, scene.actor(n.sprite, n.x, n.y, { marker: true, facing: n.facing }))
  if (!keepPos) vil.pos = at === 'gate' ? VILA_RETURN : VILA_SPAWN
  vil.hero = scene.actor(LOOKS[st.char?.look ?? 'violeta']?.sprite ?? 'mage', vil.pos[0], vil.pos[1], { base: true, facing: at === 'spawn' && st.char?.tutorial ? -1 : 1 })
  vil.walking = false
  vil.token++
  $('title').textContent = 'Vila do Sino'
  const badge = $('turn')
  badge.textContent = 'VILA'
  badge.className = 'badge village'
  $('pill').hidden = true
  $('retreat').hidden = true
  renderCard()
  villageHint()
  renderTutorial()
  if (patrol) { st.patrolShown = patrol; openPatrolSummary(patrol) }
}
const npcAt = (x: number, y: number) => NPCS.find((n) => n.x === x && n.y === y)
const walkable = (x: number, y: number) => standable(VILA, x, y) && !npcAt(x, y)
function villagePath(from: XY, goals: XY[]): XY[] | null {
  const want = new Set(goals.map(([x, y]) => key(x, y)))
  if (want.has(key(from[0], from[1]))) return []
  const prev = new Map<string, string | null>([[key(from[0], from[1]), null]])
  const q: XY[] = [from]
  while (q.length) {
    const [x, y] = q.shift()!
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = x + dx, ny = y + dy, k = key(nx, ny)
      if (prev.has(k) || !walkable(nx, ny)) continue
      prev.set(k, key(x, y))
      if (want.has(k)) {
        const out: XY[] = []
        let c: string | null = k
        while (c && c !== key(from[0], from[1])) { const [cx, cy] = c.split(',').map(Number); out.unshift([cx, cy]); c = prev.get(c) ?? null }
        return out
      }
      q.push([nx, ny])
    }
  }
  return null
}
type Target = { kind: 'npc'; npc: Npc } | { kind: 'gate' } | { kind: 'spot'; id: string } | null
function targetAt(x: number, y: number): Target {
  const n = npcAt(x, y)
  if (n) return { kind: 'npc', npc: n }
  if (GATE_CELLS.some(([gx, gy]) => gx === x && gy === y)) return { kind: 'gate' }
  const s = SPOTS.find((sp) => sp.cells.some(([sx, sy]) => sx === x && sy === y))
  if (s) return { kind: 'spot', id: s.id }
  return null
}
function villageTap(c: XY) {
  if (st.panel && !sideOpen()) return
  const [x, y] = c
  const t = targetAt(x, y)
  let goals: XY[]
  if (t?.kind === 'npc') goals = t.npc.facing < 0 ? [[x - 1, y], [x, y + 1], [x + 1, y], [x, y - 1]] : [[x + 1, y], [x, y + 1], [x - 1, y], [x, y - 1]]
  else if (t?.kind === 'spot' && !walkable(x, y)) {
    const cells = SPOTS.find((s) => s.id === t.id)!.cells
    goals = cells.flatMap(([cx, cy]) => [[cx + 1, cy], [cx - 1, cy], [cx, cy + 1], [cx, cy - 1]] as XY[])
  } else goals = [[x, y]]
  goals = goals.filter(([gx, gy]) => walkable(gx, gy))
  let path = villagePath(vil.pos, goals)
  // com NPC, prefere parar de frente para ele (à esquerda na tela), sem esconder ninguém atrás do herói
  if (t?.kind === 'npc' && path) {
    const front = villagePath(vil.pos, goals.slice(0, 1))
    if (front && front.length <= path.length + 2) path = front
  }
  if (!path) { hint('Não dá para chegar ali'); return }
  if (!t) { const tc = scene.g.top(x, y); void tc; scene.setHighlights({ move: [x, y] }) }
  void walk(path, t, [x, y])
}
async function walk(path: XY[], t: Target, look: XY) {
  const my = ++vil.token
  if (!vil.hero) return
  // espera o passo em andamento terminar antes de seguir o novo caminho
  while (vil.walking) { await new Promise((r) => setTimeout(r, 20)); if (my !== vil.token) return }
  vil.walking = true
  const a = vil.hero
  await scene.walkActor(a, path, 170, () => my !== vil.token)
  vil.pos = [a.x, a.y]
  vil.walking = false
  if (my !== vil.token) return
  scene.setHighlights({})
  const lc = scene.g.center(look[0], look[1])
  if (lc.x !== a.c.x) a.face(lc.x > a.c.x ? 1 : -1)
  villageHint()
  if (t) interact(t)
  else if (GATE_CELLS.some(([gx, gy]) => gx === vil.pos[0] && gy === vil.pos[1])) interact({ kind: 'gate' })
}
function openHuntsFromVillage(fromScout = false) {
  // tutorial: o portão abre direto na Cripta do Sino, já destacada
  if (tutStep() === 'portao' || tutStep() === 'caca') { advanceToHunt(); st.hunt = 'cripta' }
  openHunts(fromScout)
}
function advanceToHunt() { if (tutStep() === 'portao') { st.char!.tutorial = 'caca'; send({ t: 'tutorial', step: 'caca' }); renderTutorial() } }
function interact(t: NonNullable<Target>) {
  if (t.kind === 'gate') return openHuntsFromVillage()
  if (t.kind === 'npc' && t.npc.id === 'lia') {
    const step = tutStep()
    const line = step ? liaLine(step) : 'Quando quiser, a gente desce de novo. Eu seguro a linha de frente; você cuida dos raios.'
    return showModal(`<div class="sheet talk"><div class="npc-head"><span data-sprite="warrior"></span><div><h2>Lia</h2><p>“${esc(line)}”</p></div></div>${sheetFoot()}</div>`, 'talk'), stills()
  }
  if (t.kind === 'npc') return t.npc.id === 'mercador' ? openShop() : openHuntsFromVillage(true)
  if (t.id === 'banca') return openShop()
  const s = SPOTS.find((x) => x.id === t.id)!
  showModal(`<div class="sheet talk"><h2>${esc(s.name)}</h2><p>${esc(s.text)}</p>${sheetFoot()}</div>`, 'talk')
}
function nearbyTarget(): Target {
  const [x, y] = vil.pos
  for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const t = targetAt(x + dx, y + dy); if (t) return t }
  return targetAt(x, y)
}
function villageHint() {
  const t = nearbyTarget()
  const line = t?.kind === 'npc' ? `${t.npc.name} · toque para ${t.npc.id === 'mercador' ? 'negociar' : t.npc.id === 'lia' ? 'conversar' : 'ver as caçadas'}`
    : t?.kind === 'gate' ? 'Portão da vila · toque para escolher uma caçada'
    : t?.kind === 'spot' ? SPOTS.find((s) => s.id === t.id)!.name
    : 'Toque no chão para andar · teclado: WASD ou setas'
  setChatLine({ who: 'Vila', text: line, kind: 'system' })
}
function stepKey(dx: number, dy: number) {
  if (st.panel && !sideOpen()) return
  if (vil.walking) return
  const nx = vil.pos[0] + dx, ny = vil.pos[1] + dy
  const t = targetAt(nx, ny)
  if (!walkable(nx, ny)) { if (t) interact(t); return }
  void walk([[nx, ny]], null, [nx, ny])
}
function onKey(e: KeyboardEvent) {
  const typing = (e.target as HTMLElement).tagName === 'INPUT'
  if (e.key === 'Escape' && st.panel) return closePanel()
  if (typing) return
  if (st.mode === 'village') {
    const k = e.key.toLowerCase()
    const dir: Record<string, XY> = { arrowup: [0, -1], w: [0, -1], arrowright: [1, 0], d: [1, 0], arrowdown: [0, 1], s: [0, 1], arrowleft: [-1, 0], a: [-1, 0] }
    if (dir[k]) { e.preventDefault(); stepKey(...dir[k]) }
    if ((k === 'enter' || k === 'e' || k === ' ') && !st.panel) { const t = nearbyTarget(); if (t) { e.preventDefault(); interact(t) } }
    if (k === 'i' || k === 'm') openSheet('mochila')
    return
  }
  if (st.mode === 'battle' && e.key === 'Enter' && !st.panel && isMyTurn()) onConfirm()
}

// ------------------------------------------------------------------ batalha
function enterBattle() {
  st.mode = 'battle'
  document.body.className = 'mode-battle'
  $('select').hidden = true
  if (st.panel === 'shop' || st.panel === 'hunts' || st.panel === 'talk') closePanel(false)
  scene.clearUnits()
  st.turnKey = ''
}

function enqueue(room: RoomState, events: Ev[]) {
  backlog++
  chain = chain.then(async () => {
    if (st.mode !== 'battle') { backlog--; return }
    const prev = st.room
    scene.hostId = room.hostId
    if (!prev || (prev.battle.id !== room.battle.id && !events.some((e) => e.k === 'start')) || prev.id !== room.id || !scene.views.size) scene.sync(room.battle)
    scene.speed = backlog > 2 ? 3 : backlog > 1 ? 1.6 : 1
    if (events.some((e) => e.k !== 'say' && e.k !== 'mark')) { scene.setHighlights({}); hideTip() }
    st.room = { ...room, battle: prev?.battle ?? room.battle }
    // aba em segundo plano: requestAnimationFrame para, então aplica o estado sem animar
    if (document.hidden) { for (const e of events) onEvent(e) }
    else await scene.play(events, room.battle)
    st.room = room
    if (st.mode === 'battle') scene.sync(room.battle)
    backlog--
    afterState(events)
  }).catch((e) => { backlog = Math.max(0, backlog - 1); console.error(e) })
}

function onEvent(e: Ev) {
  if (e.k === 'say') setChatLine({ who: e.who, text: e.text, kind: e.kind } as ChatMsg)
  if (e.k === 'end' && st.room?.patrol.on) toast(e.status === 'victory' ? 'Incursão vencida! Coletando recompensas…' : 'O herói caiu. Patrulha interrompida.')
}

const battle = (): Battle | null => st.room?.battle ?? null
const mine = (): Unit | undefined => battle()?.units.find((u) => u.owner === st.me)
const regionOf = (): RegionId => st.room?.region ?? 'cripta'
function patrolControls() {
  const r = st.room
  return !!r && r.kind === 'solo' && r.patrol.on && r.patrol.takeover !== 'manual'
}
function isMyTurn() {
  const b = battle()
  if (st.mode !== 'battle' || !b || b.status !== 'active' || backlog > 0) return false
  const u = current(b)
  return !!u && u.owner === st.me && !patrolControls()
}
const unlockedPatrol = (r: RegionId = regionOf()) => !!st.char?.regions.includes(patrolKey(r))

function afterState(events: Ev[]) {
  const b = battle()
  if (!b) return
  const tk = `${b.id}:${b.round}:${b.turn}`
  if (isMyTurn() && tk !== st.turnKey) {
    st.turnKey = tk
    const me = mine()!
    st.sel.item = null
    if (!st.sel.spell || !(me.spells.includes(st.sel.spell) || me.basic === st.sel.spell)) st.sel.spell = me.spells.includes('tempestade') ? 'tempestade' : me.spells[0] ?? me.basic
    st.sel.move = null
    st.sel.showRange = false
    st.sel.target = autoTarget(st.sel.spell)
    // a magia mantida do turno anterior ficou sem alvo? tenta as outras preparadas
    if (!st.sel.target) for (const sp of [...me.spells, me.basic]) { const t = autoTarget(sp); if (t) { st.sel.spell = sp; st.sel.target = t; break } }
  } else if (isMyTurn()) {
    const me = mine()!
    if (st.sel.spell && (!st.sel.target || !evaluate(b, me, st.sel.spell, st.sel.target[0], st.sel.target[1]).ok)) st.sel.target = autoTarget(st.sel.spell)
    st.sel.move = null
  }
  if (st.room?.kind === 'coop' && st.char && !st.askedName && st.room.guestId === st.me && st.char.name === st.room.names[st.room.hostId]) {
    st.askedName = true
    openName()
  }
  if (events.some((e) => e.k === 'end') && !st.room?.patrol.on) st.dismissed = ''
  if (events.some((e) => (e.k === 'cast' || e.k === 'item' || e.k === 'skip') && e.u === mine()?.id)) tut.battleTipDone = true
  render()
}

function autoTarget(spell: SpellId | null): XY | null {
  const b = battle(), me = mine()
  if (!b || !me || !spell) return null
  const s = SPELLS[spell]
  if (s.target === 'ally') return [me.x, me.y]
  let best: { n: number; c: XY; onFoe: boolean; hp: number } | null = null
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) {
      const ev = evaluate(b, me, spell, x, y)
      if (!ev.ok) continue
      const n = ev.targets.length
      const foe = unitAt(b, x, y)
      const onFoe = !!foe && foe.team !== me.team
      const hp = ev.targets.reduce((a, t) => a + t.hp, 0)
      if (!best || n > best.n || (n === best.n && (onFoe && !best.onFoe)) || (n === best.n && onFoe === best.onFoe && hp < best.hp)) best = { n, c: [x, y], onFoe, hp }
    }
  return best?.c ?? null
}

function onTap(c: XY) {
  const b = battle()
  if (!b) return
  const [x, y] = c
  if (st.sel.markMode) {
    st.sel.markMode = false
    hint('')
    send({ t: 'mark', x, y })
    return
  }
  const u = unitAt(b, x, y)
  if (u) showTip(u)
  else hideTip()
  if (!isMyTurn()) { render(); return }
  const me = mine()!
  if (st.sel.item && !u) st.sel.item = null
  const s = st.sel.spell ? SPELLS[st.sel.spell] : null
  if (st.sel.move && st.sel.move.x === x && st.sel.move.y === y) return onConfirm()
  if (u && u.team !== me.team) {
    st.sel.move = null
    st.sel.item = null
    if (!s || s.target === 'ally') st.sel.spell = me.basic
    const sp = SPELLS[st.sel.spell!]
    const inArea = sp.area && st.sel.target && areaCells(st.sel.spell!, st.sel.target[0], st.sel.target[1]).some(([ax, ay]) => ax === x && ay === y)
    if (inArea) { /* só consulta: mantém a mira que já pega esse inimigo */ }
    else if (dist(me.x, me.y, x, y) <= sp.range) st.sel.target = [x, y]
    else hint(`${u.name} está fora do alcance de ${sp.name} (${sp.range})`)
  } else if (u) {
    st.sel.move = null
    if (s?.target === 'ally') {
      if (dist(me.x, me.y, x, y) <= s.range) st.sel.target = [x, y]
      else hint('Aliado fora do alcance')
    }
  } else {
    const reach = b.moved ? null : reachable(b, me)
    const node = reach?.get(key(x, y))
    const path = node && node.d > 0 ? pathTo(reach!, x, y) : null
    if (path) {
      st.sel.move = { x, y, path }
    } else if (s && s.target === 'cell' && dist(me.x, me.y, x, y) <= s.range) {
      st.sel.move = null
      st.sel.target = [x, y]
    } else {
      st.sel.move = null
      hint(b.moved ? 'Você já andou neste turno' : me.slowed ? 'Preso na teia: movimento reduzido' : 'Casa fora do alcance de movimento')
    }
  }
  st.sel.showRange = true
  render()
}

function onConfirm() {
  const b = battle()
  const r = st.room
  if (!b || !r) return
  if (b.status === 'lobby') { if (r.hostId === st.me) send({ t: 'coop', cmd: 'start' }); return }
  if (b.status !== 'active') { if (r.hostId === st.me) send({ t: 'next' }); return }
  if (!isMyTurn()) return
  const me = mine()!
  if (st.sel.move) {
    send({ t: 'act', a: { type: 'move', x: st.sel.move.x, y: st.sel.move.y } })
    st.sel.move = null
    return
  }
  if (st.sel.item) { send({ t: 'act', a: { type: 'item', item: st.sel.item } }); st.sel.item = null; return }
  if (!st.sel.spell) { send({ t: 'act', a: { type: 'end' } }); return }
  const t = st.sel.target
  if (!t) return hint('Escolha um alvo no tabuleiro')
  const ev = evaluate(b, me, st.sel.spell, t[0], t[1])
  if (!ev.ok) return hint(ev.reason ?? 'Alvo inválido')
  send({ t: 'act', a: { type: 'cast', spell: st.sel.spell, x: t[0], y: t[1] } })
}

function selectSpell(id: SpellId) {
  if (!isMyTurn()) { toast(SPELLS[id].name + ': ' + SPELLS[id].desc); return }
  st.sel.item = null
  if (st.sel.spell === id) { st.sel.spell = null; st.sel.target = null }
  else { st.sel.spell = id; st.sel.target = autoTarget(id); st.sel.move = null; st.sel.showRange = true }
  render()
}
function selectItem(id: string) {
  if (!isMyTurn()) { toast(ITEMS[id].name + ': ' + ITEMS[id].desc); return }
  st.sel.item = st.sel.item === id ? null : id
  st.sel.move = null
  render()
}

// ------------------------------------------------------------------ desenho da interface
function renderCard() {
  const ch = st.char
  if (!ch) return
  const es = effectiveStats(ch)
  const me = st.mode === 'battle' ? mine() : undefined
  const hp = me ? me.hp : es.hpMax, hpMax = me ? me.hpMax : es.hpMax
  const mp = me ? me.mp : es.mpMax, mpMax = me ? me.mpMax : es.mpMax
  ;($('portraitImg') as HTMLImageElement).src = portraitOf(ch.look)
  $('heroName').textContent = ch.name
  $('heroSub').textContent = `${CLASSES[ch.classe]?.name ?? 'Mago'} · Nv. ${ch.level} · ${ch.gold} ouro`
  $('hpFill').style.width = (100 * hp) / hpMax + '%'
  $('mpFill').style.width = (100 * mp) / mpMax + '%'
  $('hpTxt').textContent = `${hp} / ${hpMax}`
  $('mpTxt').textContent = `${mp} / ${mpMax}`
}

function render() {
  if (st.mode !== 'battle') return
  renderTutorial()
  const r = st.room, b = battle()
  if (!r || !b) return
  const cur = current(b)
  const me = mine()
  const my = isMyTurn()
  $('title').textContent = REGIONS[regionOf()]?.name ?? 'Cripta do Sino'

  const badge = $('turn')
  let bt = 'SEU TURNO', bc = ''
  if (b.status === 'lobby') { bt = r.code ? 'SALA ' + r.code : 'SALA'; bc = 'wait' }
  else if (b.status === 'victory') { bt = 'VITÓRIA'; bc = r.patrol.on ? 'patrol' : '' }
  else if (b.status === 'defeat') { bt = r.result?.retreat ? 'RECUO' : 'DERROTA'; bc = 'enemy' }
  else if (patrolControls()) { bt = 'PATRULHANDO'; bc = 'patrol' }
  else if (cur?.owner === st.me) { bt = 'SEU TURNO' }
  else if (cur?.team === 'enemy') { bt = 'TURNO INIMIGO'; bc = 'enemy' }
  else if (cur) { bt = 'TURNO DE ' + cur.name.toUpperCase(); bc = 'wait' }
  badge.textContent = bt
  badge.className = 'badge ' + bc
  const pill = $('pill')
  pill.hidden = true
  pill.className = 'pill'
  if (r.kind === 'solo' && r.hostId === st.me && unlockedPatrol() && !st.char?.tutorial) { // no tutorial a patrulha fica para depois
    if (!r.patrol.on) { pill.hidden = false; pill.textContent = '▶ Patrulhar'; pill.dataset.act = 'patrol' }
    else if (r.patrol.takeover === 'manual') { pill.hidden = false; pill.textContent = '↩ Devolver à patrulha'; pill.className = 'pill on'; pill.dataset.act = 'resume' }
  }
  $('retreat').hidden = !(b.status === 'active' && r.hostId === st.me && !r.patrol.on)

  const last = r.chat.at(-1)
  if (last) setChatLine(last)
  const unread = r.chat.filter((m) => m.kind === 'player' && m.pid !== st.me && m.id > st.chatSeen).length
  const cb = $('chatBadge')
  cb.hidden = !unread || st.panel === 'chat'
  cb.textContent = String(unread)
  if (st.panel === 'chat') st.chatSeen = r.chat.at(-1)?.id ?? 0

  renderCard()

  const patrolBar = patrolControls()
  $('actions').hidden = patrolBar
  $('patrolbar').hidden = !patrolBar
  if (patrolBar) renderPatrol(r)
  else renderActions(r, b, me, my)

  if (my && me && backlog === 0) {
    const h: Parameters<typeof scene.setHighlights>[0] = {}
    if (st.sel.move) {
      const reach = reachable(b, me)
      h.reach = [...reach.values()].filter((n) => n.d > 0 && n.stand).map((n) => [n.x, n.y] as XY)
      h.path = st.sel.move.path.slice(0, -1)
      h.move = [st.sel.move.x, st.sel.move.y]
    } else if (st.sel.item) {
      h.ally = [[me.x, me.y]]
    } else if (st.sel.spell) {
      const s = SPELLS[st.sel.spell]
      if (st.sel.showRange) h.range = rangeCells(me, st.sel.spell, b)
      if (st.sel.target) {
        if (s.target === 'ally') h.ally = [st.sel.target]
        else h.aoe = s.area ? areaCells(st.sel.spell, st.sel.target[0], st.sel.target[1]) : [st.sel.target]
      }
    }
    scene.setHighlights(h)
  } else if (backlog === 0) scene.setHighlights({})

  if (!st.panel || st.panel === 'result') {
    if (r.result && !r.patrol.on && st.dismissed !== b.id) openResult(r.result, r.region)
    else if (st.panel === 'result') closePanel(false)
  }
  if (st.panel === 'chat') renderChatPanel()
  positionTip()
}

function renderActions(r: RoomState, b: Battle, me: Unit | undefined, my: boolean) {
  const actions = $('actions')
  actions.classList.toggle('mine', my)
  const spells: SpellId[] = me ? [...me.spells] : [...(st.char?.prepared ?? [])]
  const basic: SpellId = me?.basic ?? 'dardo'
  const skills = $('skills')
  skills.innerHTML = ''
  for (const id of [...spells, basic]) {
    const s = SPELLS[id]
    const btn = document.createElement('button')
    btn.className = 'skill' + (st.sel.spell === id && !st.sel.item && my ? ' sel' : '') + (s.basic ? ' basic' : '') + (me && me.mp < s.cost ? ' off' : '')
    btn.title = `${s.name} — ${s.desc}`
    btn.setAttribute('aria-label', s.name)
    btn.innerHTML = `<img alt="" src="${ASSET}${s.icon}.png">` + (s.cost ? `<span class="cost">${s.cost}</span>` : '')
    btn.onclick = () => selectSpell(id)
    skills.appendChild(btn)
  }
  for (const [id, q] of Object.entries(me?.potions ?? {})) {
    if (!q) continue
    const btn = document.createElement('button')
    btn.className = 'skill potion' + (st.sel.item === id && my ? ' sel' : '')
    btn.title = `${ITEMS[id].name} — ${ITEMS[id].desc}`
    btn.setAttribute('aria-label', ITEMS[id].name)
    btn.innerHTML = `<img alt="" src="${ASSET}item_${id}.png"><span class="cost">×${q}</span>`
    btn.onclick = () => selectItem(id)
    skills.appendChild(btn)
  }
  const name = $('spellName'), meta = $('spellMeta'), btn = $<HTMLButtonElement>('confirm')
  btn.className = 'confirm'
  btn.disabled = false
  if (b.status === 'lobby') {
    name.textContent = 'Sala cooperativa · ' + (REGIONS[regionOf()]?.name ?? '')
    meta.innerHTML = r.guestId ? `${esc(r.names[r.guestId] ?? 'Parceiro')} está na vaga da Lia.` : `Código <b>${r.code}</b> · toque em Grupo para convidar`
    btn.textContent = r.hostId === st.me ? 'Começar' : 'Aguarde'
    btn.disabled = r.hostId !== st.me
    return
  }
  if (b.status !== 'active') {
    name.textContent = b.status === 'victory' ? 'Região limpa' : r.result?.retreat ? 'Você recuou' : 'Derrota'
    meta.textContent = r.hostId === st.me ? 'Caçar de novo ou voltar à vila' : 'Aguardando o anfitrião'
    btn.textContent = 'Voltar à vila'
    btn.className = 'confirm move'
    btn.onclick = () => send({ t: 'leave' })
    btn.disabled = !!r.result?.story && r.hostId === st.me
    return
  }
  btn.onclick = onConfirm
  if (my && st.sel.move) {
    name.textContent = 'Mover'
    meta.textContent = `${st.sel.move.path.length} casa(s)${me?.slowed ? ' · preso na teia' : ''} · toque de novo para confirmar`
    btn.textContent = 'Mover'
    btn.className = 'confirm move'
    return
  }
  if (my && st.sel.item) {
    const it = ITEMS[st.sel.item]
    name.textContent = it.name
    meta.textContent = `${it.desc}`
    btn.textContent = 'Beber'
    return
  }
  const spell = st.sel.spell
  if (!spell) {
    name.textContent = 'Sem ação'
    meta.textContent = my ? 'Toque numa habilidade para mirar, ou encerre o turno' : ''
    btn.textContent = my ? 'Encerrar' : 'Aguarde'
    btn.disabled = !my
    return
  }
  const s = SPELLS[spell]
  name.textContent = s.name
  btn.textContent = s.verb
  let info = `${s.cost ? s.cost + ' MP' : 'sem custo'} · alcance ${s.range}`
  if (my && me) {
    const t = st.sel.target
    const ev = t ? evaluate(b, me, spell, t[0], t[1]) : null
    if (!ev?.ok) {
      btn.disabled = true
      info = `<span class="warn">${esc(ev?.reason ?? (foesOf(b, me).length ? 'Sem alvo ao alcance' : 'Sem alvo'))}</span>`
    } else if (s.effect !== 'shield') {
      // a prévia usa a mesma conta da batalha (atributos com equipamento, defesa, proteção da sentinela)
      const dmg = ev.targets.map((u) => previewDamage(b, me, spell, u))
      info += ` · ${ev.targets.length > 1 ? ev.targets.length + ' alvos · ' : ''}dano ${dmg.join(' + ')}${ev.targets.some((u) => guarded(b, u)) ? ' (protegido)' : ''}`
    }
    meta.innerHTML = info + (b.moved || !ev?.ok ? `<br><button id="pass">passar turno</button>` : '')
    $('pass')?.addEventListener('click', () => send({ t: 'act', a: { type: 'end' } }))
  } else {
    btn.disabled = true
    meta.textContent = info
  }
}

function renderPatrol(r: RoomState) {
  const s = r.patrol.summary
  $('pcount').textContent = s ? `Incursão ${Math.max(1, s.incursions)} · ${s.wins} vitória${s.wins === 1 ? '' : 's'} · +${s.xp} XP` : ''
  $('preason').textContent = r.patrol.reason ? 'Decisão: ' + r.patrol.reason : 'Analisando o tabuleiro…'
  const take = $<HTMLButtonElement>('ptake')
  take.disabled = r.patrol.takeover === 'pending'
  take.textContent = r.patrol.takeover === 'pending' ? 'Assume no próximo turno…' : 'Assumir no próximo turno'
  const stop = $<HTMLButtonElement>('pstop')
  stop.className = 'ghost' + (r.patrol.stopAfter ? ' on' : '')
  stop.textContent = r.patrol.stopAfter ? 'Volta à vila após esta incursão ✓' : 'Encerrar após esta incursão'
}

function setChatLine(m: Pick<ChatMsg, 'who' | 'text' | 'kind'>) {
  const el = $('chatLine')
  el.className = m.kind === 'patrol' ? 'patrol' : m.kind === 'system' ? 'system' : ''
  el.innerHTML = m.kind === 'system' ? esc(m.text) : `<span class="who">${esc(m.who)}:</span> ${esc(m.text)}`
}

// ------------------------------------------------------------------ dica e ficha rápida do inimigo
let tipUnit: string | null = null
function showTip(u: Unit) {
  tipUnit = u.id
  const el = $('tip')
  const b = battle()!
  const me = mine()
  const s = st.sel.spell ? SPELLS[st.sel.spell] : null
  const d = me ? dist(me.x, me.y, u.x, u.y) : 0
  const sight = me && s && s.target !== 'ally' && u.team === 'enemy' ? evaluate(b, me, st.sel.spell!, u.x, u.y) : null
  const extra = [
    u.frozen ? 'congelado' : '', u.shield ? `escudo ${u.shield}` : '', u.webbed || u.slowed ? 'preso na teia' : '',
    u.charge?.length ? 'marcou uma investida!' : '', guarded(b, u) ? 'protegido pela sentinela (metade do dano)' : '',
    sight ? (sight.ok ? `ao alcance (${d})` : sight.reason === 'Fora de alcance' ? `fora de alcance (${d}/${s!.range})` : sight.reason ?? '') : '',
  ].filter(Boolean).join(' · ')
  const hintTxt = u.enemy ? ENEMIES[u.enemy]?.hint : ''
  el.className = 'tip' + (u.team === 'ally' ? ' ally' : '')
  el.innerHTML = `<b>${esc(u.name)}${u.boss ? ' <span class="tag boss">chefe</span>' : ''}</b><div class="tbar"><i style="width:${(100 * u.hp) / u.hpMax}%"></i></div><small>Vida ${u.hp}/${u.hpMax} · ATQ ${u.atk} · DEF ${u.def} · MOV ${u.mov}${extra ? '<br>' + esc(extra) : ''}${hintTxt ? '<br><i>' + esc(hintTxt) + '</i>' : ''}</small>`
  el.hidden = false
  positionTip()
}
function positionTip() {
  if (!tipUnit) return
  const p = scene.unitScreen(tipUnit)
  const el = $('tip')
  if (!p) return hideTip()
  const bw = $('board').clientWidth
  el.style.left = Math.max(110, Math.min(bw - 110, p.x)) + 'px'
  el.style.top = Math.max(110, p.y - 40 * scene.scale) + 'px'
}
function hideTip() { tipUnit = null; $('tip').hidden = true }
let hintTimer: ReturnType<typeof setTimeout> | null = null
function hint(text: string) {
  const el = $('hint')
  el.textContent = text
  el.hidden = !text
  if (hintTimer) clearTimeout(hintTimer)
  if (text && !st.sel.markMode) hintTimer = setTimeout(() => (el.hidden = true), 2600)
}
function toast(text: string, err = false) {
  const d = document.createElement('div')
  d.className = 'toast'
  if (err) d.style.borderColor = '#7a2e42'
  d.textContent = text
  document.body.appendChild(d)
  setTimeout(() => d.remove(), 2800)
}

// ------------------------------------------------------------------ painéis
function bindUI() {
  bindSelect()
  $('confirm').onclick = onConfirm
  $('portrait').onclick = () => openSheet('ficha')
  $('chat').onclick = () => (st.mode === 'village' ? (nearbyTarget() ? interact(nearbyTarget()!) : openChat()) : openChat())
  $('pill').onclick = () => send({ t: 'patrol', cmd: $('pill').dataset.act === 'resume' ? 'resume' : 'start' })
  $('retreat').onclick = () => {
    showModal(`<div class="sheet"><h2>Recuar para a vila?</h2><p>A caçada termina sem recompensa. Poções já usadas não voltam. Seu progresso fica salvo.</p>
      <div class="btns"><button class="btn alt" data-act="close">Continuar lutando</button><button class="btn" data-act="retreat">Recuar</button></div></div>`, 'talk')
  }
  $('ptake').onclick = () => send({ t: 'patrol', cmd: 'takeover' })
  $('pstop').onclick = () => send({ t: 'patrol', cmd: st.room?.patrol.stopAfter ? 'cancelStop' : 'stopAfter' })
  $('coachSkip').onclick = () => {
    if (!st.char?.tutorial) return
    st.char.tutorial = null
    tut.battleTipDone = true
    send({ t: 'tutorial', step: 'skip' })
    renderTutorial()
    toast('Tutorial pulado. Caçadas, Banca e Mochila ficam na barra de baixo.')
  }
  $('vbag').onclick = () => openSheet('mochila')
  $('vhunt').onclick = () => {
    // vai até o portão e abre o quadro de caças
    const path = villagePath(vil.pos, GATE_CELLS.filter(([x, y]) => walkable(x, y)))
    advanceToHunt() // o atalho conta como chegar ao portão
    if (path && path.length) void walk(path, { kind: 'gate' }, GATE_CELLS[0])
    else openHuntsFromVillage()
  }
  $('vshop').onclick = () => villageTap([NPCS[0].x, NPCS[0].y])
  $('vswitch').onclick = () => send({ t: 'switch' })
  $('modal').addEventListener('click', (e) => {
    const t = e.target as HTMLElement
    if (t === $('modal') && st.panel !== 'name') return closePanel()
    const a = t.closest<HTMLElement>('[data-act]')
    if (!a) return
    const act = a.dataset.act!
    const arg = a.dataset.arg ?? ''
    switch (act) {
      case 'close': return closePanel()
      case 'tab': st.bagSel = null; st.slotSel = null; return openSheet(arg as typeof st.tab)
      case 'bagSel': st.bagSel = st.bagSel === arg ? null : arg; st.slotSel = null; return openSheet('mochila')
      case 'slotSel': st.slotSel = st.slotSel === arg ? null : (arg as Slot); st.bagSel = null; return openSheet('mochila')
      case 'equip': st.bagSel = null; return send({ t: 'equip', item: arg })
      case 'unequip': st.slotSel = null; return send({ t: 'unequip', slot: arg as Slot })
      case 'compare': st.tab = 'mochila'; st.bagSel = arg; return openSheet('mochila')
      case 'prep': return togglePrepared(arg as SpellId)
      case 'next': closePanel(); return send({ t: 'next' })
      case 'leave': closePanel(); return send({ t: 'leave' })
      case 'retreat': closePanel(false); return send({ t: 'retreat' })
      case 'patrol': closePanel(); return send({ t: 'patrol', cmd: 'start' })
      case 'story': return send({ t: 'story', choice: arg as 'tocar' | 'silenciar' })
      case 'sheet': return openSheet('mochila')
      case 'dismissPatrol': st.patrolShown = null; return closePanel()
      case 'report': return send({ t: 'report' })
      case 'coopCreate': closePanel(false); return send({ t: 'coop', cmd: 'create', region: (arg || 'cripta') as RegionId })
      case 'coopJoin': { const v = ($('joinCode') as HTMLInputElement).value; if (v.trim()) send({ t: 'coop', cmd: 'join', code: v }); return }
      case 'coopLeave': return send({ t: 'coop', cmd: 'leave' })
      case 'copy': return copyInvite()
      case 'markMode': closePanel(); st.sel.markMode = true; $('hint').hidden = false; $('hint').textContent = 'Toque numa casa para marcar para o parceiro'; return
      case 'sendChat': return sendChat()
      case 'saveName': { const v = ($('nameInput') as HTMLInputElement).value; send({ t: 'rename', name: v }); return closePanel() }
      case 'rename': return openName()
      case 'shopTab': st.shopTab = arg as 'buy' | 'sell'; return openShop()
      case 'qty': { const [id, d] = arg.split(':'); const max = st.shopTab === 'sell' ? st.char?.inventory[id] ?? 1 : 20; st.qty[id] = Math.max(1, Math.min(max, (st.qty[id] ?? 1) + Number(d))); return openShop() }
      case 'buy': return send({ t: 'buy', item: arg, qty: st.qty[arg] ?? 1 })
      case 'sell': return send({ t: 'sell', item: arg, qty: Math.min(st.qty[arg] ?? 1, st.char?.inventory[arg] ?? 0) })
      case 'huntSel': st.hunt = arg as RegionId; return openHunts()
      case 'huntBack': st.hunt = null; return openHunts()
      case 'drop': st.dropOpen = st.dropOpen === arg ? '' : arg; return openHunts()
      case 'huntGo': closePanel(false); return send({ t: 'hunt', region: arg as RegionId })
      case 'huntPatrol': closePanel(false); send({ t: 'hunt', region: arg as RegionId }); return send({ t: 'patrol', cmd: 'start' })
      case 'patrolAgain': { st.patrolShown = null; closePanel(false); const reg = (arg || regionOf()) as RegionId; send({ t: 'hunt', region: reg }); return send({ t: 'patrol', cmd: 'start' }) }
    }
  })
  $('modal').addEventListener('keydown', (e) => {
    const t = e.target as HTMLElement
    if (e.key !== 'Enter') return
    if (t.id === 'chatInput') sendChat()
    if (t.id === 'joinCode') send({ t: 'coop', cmd: 'join', code: (t as HTMLInputElement).value })
    if (t.id === 'nameInput') { send({ t: 'rename', name: (t as HTMLInputElement).value }); closePanel() }
  })
}

// no computador, ficha, banca e caçadas abrem num painel lateral e o herói continua visível
const SIDE_PANELS: Panel[] = ['sheet', 'shop', 'hunts']
const sideOpen = () => !$('modal').hidden && $('modal').classList.contains('side')
function sidePanel() {
  const side = window.innerWidth >= 1000 && SIDE_PANELS.includes(st.panel) && st.mode !== 'select'
  $('modal').classList.toggle('side', side)
  document.body.classList.toggle('side-open', side)
  scene.layout()
}
function showModal(html: string, panel: Panel) {
  const m = $('modal')
  const keepScroll = st.panel === panel ? m.querySelector('.sheet')?.scrollTop ?? 0 : 0
  st.panel = panel
  m.innerHTML = html
  m.hidden = false
  sidePanel()
  const sh = m.querySelector('.sheet')
  if (sh && keepScroll) sh.scrollTop = keepScroll
}
function closePanel(markDismissed = true) {
  if (st.panel === 'result' && markDismissed && st.room) st.dismissed = st.room.battle.id
  if (st.panel === 'shop' && tut.shopIntro) { tut.shopIntro = false; setTimeout(() => toast('Tutorial concluído. A vila é sua: Caçadas, Banca e Mochila ficam na barra de baixo.'), 50) }
  st.panel = null
  $('modal').hidden = true
  $('modal').innerHTML = ''
  $('modal').classList.remove('side')
  document.body.classList.remove('side-open')
  scene.layout()
  if (st.mode === 'battle') render()
  if (st.mode === 'village') villageHint()
}
const stills = (scale = 2) => { for (const s of $('modal').querySelectorAll<HTMLElement>('[data-sprite]')) s.appendChild(scene.still(s.dataset.sprite!, 'idle0', scale)) }
const sheetFoot = () => `<div class="sheet-foot"><button class="btn alt" data-act="close">Fechar</button></div>`
const closeX = `<button class="x" data-act="close" aria-label="Fechar">×</button>`

const icon = (name: string) => `<img alt="" src="${ASSET}${name}.png">`
const itemRow = (id: string, qty: number, extra = '', act = '') => {
  const it = ITEMS[id]
  return `<div class="row ${it.rarity}${act ? ' tap' : ''}${st.bagSel === id ? ' picked' : ''}" ${act}>${icon('item_' + id)}<div class="grow"><b>${esc(it.name)}${qty > 1 ? ' ×' + qty : ''}</b><small>${esc(it.desc)}</small></div>${extra}</div>`
}

// diferença exata de atributos ao trocar a peça do espaço
function diffHtml(c: Character, itemId: string) {
  const it = ITEMS[itemId]
  if (!it.slot) return ''
  const now = effectiveStats(c)
  const next = statsWith(c, { ...c.equipment, [it.slot]: itemId })
  const rows: [string, number, number][] = [['Vida', now.hpMax, next.hpMax], ['Mana', now.mpMax, next.mpMax], ['Ataque', now.atk, next.atk], ['Defesa', now.def, next.def], ['Resistência à teia', now.webResist, next.webResist], ['Mana do anel', now.ringMana, next.ringMana]]
  const changed = rows.filter(([, a, b]) => a !== b)
  const cur = c.equipment[it.slot]
  return `<div class="compare"><div class="cmp-head"><span>${cur ? `${icon('item_' + cur)} Equipado: <b>${esc(ITEMS[cur].name)}</b>` : `Espaço de ${SLOT_NAMES[it.slot].toLowerCase()} vazio`}</span></div>
    ${changed.length ? changed.map(([n, a, b]) => `<div class="cmp"><span>${n}</span><span>${a} → <b>${b}</b></span><em class="${b > a ? 'up' : 'down'}">${b > a ? '+' : ''}${b - a}</em></div>`).join('') : '<p>Mesmos atributos.</p>'}
    <div class="btns"><button class="btn" data-act="equip" data-arg="${itemId}">Equipar${cur ? ' (o atual volta para a mochila)' : ''}</button></div></div>`
}

function openSheet(tab: typeof st.tab) {
  st.tab = tab
  const c = st.char
  if (!c) return
  const es = effectiveStats(c)
  const inBattle = st.mode === 'battle' && st.room?.battle.status === 'active'
  const tabs = `<div class="tabs">${(['ficha', 'mochila', 'grimorio'] as const).map((t) => `<button data-act="tab" data-arg="${t}" class="${t === tab ? 'on' : ''}">${{ ficha: 'Ficha', mochila: 'Mochila', grimorio: 'Grimório' }[t]}</button>`).join('')}</div>`
  let body = ''
  if (tab === 'ficha') {
    const camp = st.room?.hostId === st.me ? st.room?.campaign.choices.sino : undefined
    const spells = [...c.prepared.map((s) => SPELLS[s].name), SPELLS.dardo.name]
    body = `
      <div class="row">${icon(LOOKS[c.look]?.portrait ?? 'portrait')}<div class="grow"><b>${esc(c.name)}</b><small>${CLASSES[c.classe].name} · Nível ${c.level} · ${c.gold} de ouro</small><div class="xpbar"><i style="width:${(100 * c.xp) / xpToNext(c.level)}%"></i></div><small>${c.xp} / ${xpToNext(c.level)} XP</small></div><button class="btn alt" data-act="rename">Renomear</button></div>
      <h3>Atributos (com equipamento)</h3>
      <div class="stats">
        <div class="stat"><small>Vida</small><b>${es.hpMax}<em>${es.hpMax > c.hpMax ? '(+' + (es.hpMax - c.hpMax) + ')' : ''}</em></b></div>
        <div class="stat"><small>Mana</small><b>${es.mpMax}<em>${es.mpMax > c.mpMax ? '(+' + (es.mpMax - c.mpMax) + ')' : ''}</em></b></div>
        <div class="stat"><small>Ataque</small><b>${es.atk}<em>${es.atk > c.atk ? '(+' + (es.atk - c.atk) + ')' : ''}</em></b></div>
        <div class="stat"><small>Defesa</small><b>${es.def}<em>${es.def > c.def ? '(+' + (es.def - c.def) + ')' : ''}</em></b></div>
        <div class="stat"><small>Movimento</small><b>${es.mov} casas</b></div>
        <div class="stat"><small>Ouro</small><b>${c.gold}</b></div>
      </div>
      <h3>Magias em uso</h3><p>${spells.map(esc).join(' · ')}</p>
      <h3>Equipamento</h3><div class="slots mini">${SLOTS.map((s) => { const id = c.equipment[s]; return `<div class="slot">${id ? icon('item_' + id) : '<span class="empty"></span>'}<small>${SLOT_NAMES[s]}</small></div>` }).join('')}</div>
      <h3>Regiões</h3>
      ${REGION_ORDER.filter((r) => c.regions.includes(r)).map((r) => `<div class="row"><div class="grow"><b>${esc(REGIONS[r].name)}</b><small>Níveis ${REGIONS[r].levels.join('–')} · ${c.regions.includes(patrolKey(r)) ? 'vencida · patrulha liberada' : 'ainda não vencida'}</small></div></div>`).join('')}
      ${camp ? `<h3>Campanha</h3><p>O sino da cripta foi ${camp === 'tocar' ? 'tocado' : 'silenciado'}.</p>` : ''}
      <div class="btns"><button class="btn alt" data-act="report">Último resultado</button></div>`
  } else if (tab === 'mochila') {
    const slots = SLOTS.map((s) => {
      const id = c.equipment[s]
      return `<button class="slot ${st.slotSel === s ? 'on' : ''}" data-act="slotSel" data-arg="${s}">${id ? icon('item_' + id) : '<span class="empty"></span>'}<small>${SLOT_NAMES[s]}</small><b>${id ? esc(ITEMS[id].name) : 'vazio'}</b></button>`
    }).join('')
    const sel = st.slotSel && c.equipment[st.slotSel] ? c.equipment[st.slotSel]! : null
    const slotInfo = sel ? `<div class="compare">${itemRow(sel, 1)}<div class="btns"><button class="btn alt" data-act="unequip" data-arg="${st.slotSel}">Tirar e guardar na mochila</button></div></div>` : ''
    const inv = Object.entries(c.inventory).filter(([, q]) => q > 0)
    const equipables = inv.filter(([id]) => ITEMS[id]?.slot)
    const rest = inv.filter(([id]) => !ITEMS[id]?.slot)
    body = `<div class="slots">${slots}</div>${slotInfo}
      <h3>Mochila</h3>
      ${equipables.length ? equipables.map(([id, q]) => itemRow(id, q, `<span class="tag">${SLOT_NAMES[ITEMS[id].slot!]}</span>`, `data-act="bagSel" data-arg="${id}"`) + (st.bagSel === id ? diffHtml(c, id) : '')).join('') : '<p>Nenhum equipamento sobrando. Caçadas e a banca da Odete têm peças novas.</p>'}
      ${rest.map(([id, q]) => itemRow(id, q, ITEMS[id].kind === 'potion' ? '<span class="tag eq">combate</span>' : '')).join('')}
      ${inBattle ? '<p>Em combate: equipamentos só trocam fora da batalha.</p>' : ''}`
  } else {
    body = `<p>Escolha até ${PREPARED_SLOTS} magias. As preparadas entram na próxima caçada; o Dardo Arcano está sempre disponível.</p>
      ${CLASSES[c.classe].spells.map((id) => {
        const s = SPELLS[id]
        const learned = c.learned.includes(id)
        const prep = c.prepared.includes(id)
        return `<div class="row ${prep ? 'epico' : ''}">${icon(s.icon)}<div class="grow"><b>${esc(s.name)}${prep ? '<span class="tag">preparada</span>' : ''}</b><small>${learned ? `${s.cost} MP · alcance ${s.range} · ${esc(s.desc)}` : 'Aprendida na primeira vitória na Cripta do Sino'}</small></div>${learned ? `<button class="btn ${prep ? 'alt' : ''}" data-act="prep" data-arg="${id}">${prep ? 'Remover' : 'Preparar'}</button>` : ''}</div>`
      }).join('')}
      ${inBattle ? '<p>Você está em combate: a troca vale na próxima caçada.</p>' : ''}`
  }
  showModal(`<div class="sheet">${closeX}<h2>${esc(c.name)}</h2>${tabs}${body}${sheetFoot()}</div>`, 'sheet')
}

function togglePrepared(id: SpellId) {
  const c = st.char
  if (!c) return
  let p = [...c.prepared]
  if (p.includes(id)) p = p.filter((s) => s !== id)
  else {
    if (p.length >= PREPARED_SLOTS) { const out = p.pop()!; toast(`${SPELLS[out].name} saiu para dar lugar a ${SPELLS[id].name}`) }
    p.push(id)
  }
  if (!p.length) return toast('Mantenha pelo menos uma magia preparada', true)
  send({ t: 'prepare', spells: p })
}

// ------------------------------------------------------------------ banca da Odete
function openShop() {
  const c = st.char
  if (!c) return
  const tabs = `<div class="tabs"><button data-act="shopTab" data-arg="buy" class="${st.shopTab === 'buy' ? 'on' : ''}">Comprar</button><button data-act="shopTab" data-arg="sell" class="${st.shopTab === 'sell' ? 'on' : ''}">Vender</button></div>`
  const stepper = (id: string, max: number) => `<span class="qty"><button data-act="qty" data-arg="${id}:-1" aria-label="menos">−</button><b>${Math.min(st.qty[id] ?? 1, max)}</b><button data-act="qty" data-arg="${id}:1" aria-label="mais">+</button></span>`
  // tutorial: a visita conclui o início; comprar ou vender fica a critério do jogador
  if (tutStep() === 'odete') { tut.shopIntro = true; st.shopTab = 'buy'; st.char!.tutorial = null; send({ t: 'tutorial', step: 'fim' }); renderTutorial() }
  const intro = tut.shopIntro ? `<div class="coachbox"><p><b>Odete:</b> “Primeira caça, é? Em <b>Comprar</b> estão os suprimentos; em <b>Vender</b> eu fico com o que você trouxe da Cripta. Uma Poção de Vida sai por ${ITEMS.pocao_vida.price} de ouro, cabe no que você ganhou.”</p></div>` : ''
  let body = ''
  if (st.shopTab === 'buy') {
    // na apresentação da Odete, a Poção de Vida vem primeiro
    const order = tut.shopIntro ? ['pocao_vida', ...SHOP_ITEMS.filter((i) => i !== 'pocao_vida')] : SHOP_ITEMS
    body = order.map((id) => {
      const it = ITEMS[id]
      const q = st.qty[id] ?? 1
      const cost = it.price * q
      const after = c.gold - cost
      const have = c.inventory[id] ?? 0
      const cmp = it.slot ? (() => { const now = effectiveStats(c), nx = statsWith(c, { ...c.equipment, [it.slot!]: id }); const d = [['ATQ', nx.atk - now.atk], ['DEF', nx.def - now.def], ['Vida', nx.hpMax - now.hpMax], ['Mana', nx.mpMax - now.mpMax]].filter(([, v]) => v !== 0); return d.length ? `<small class="${(d[0][1] as number) > 0 ? 'up' : 'down'}">vs. equipado: ${d.map(([n, v]) => `${(v as number) > 0 ? '+' : ''}${v} ${n}`).join(', ')}</small>` : '<small>igual ao equipado</small>' })() : ''
      return `<div class="row shop ${it.rarity}${tut.shopIntro && id === 'pocao_vida' && after >= 0 ? ' pick' : ''}">${icon('item_' + id)}<div class="grow"><b>${esc(it.name)} <span class="price">${it.price} ouro</span></b><small>${esc(it.desc)}${have ? ` · você tem ${have}` : ''}</small>${cmp}</div>
        <div class="buy">${stepper(id, 20)}<button class="btn" data-act="buy" data-arg="${id}" ${after < 0 ? 'disabled' : ''}>Comprar · ${cost}</button><small>${after < 0 ? `faltam ${-after}` : `saldo depois: ${after}`}</small></div></div>`
    }).join('')
  } else {
    const inv = Object.entries(c.inventory).filter(([, q]) => q > 0)
    body = inv.length ? inv.map(([id, have]) => {
      const q = Math.min(st.qty[id] ?? 1, have)
      const gain = sellPrice(id) * q
      return `<div class="row shop ${ITEMS[id].rarity}">${icon('item_' + id)}<div class="grow"><b>${esc(ITEMS[id].name)} <span class="price">${sellPrice(id)} ouro</span></b><small>na mochila: ${have}</small></div>
        <div class="buy">${stepper(id, have)}<button class="btn alt" data-act="sell" data-arg="${id}">Vender · +${gain}</button><small>saldo depois: ${c.gold + gain}</small></div></div>`
    }).join('') : '<p>A mochila está vazia.</p>'
    const eq = SLOTS.map((s) => c.equipment[s]).filter(Boolean) as string[]
    if (eq.length) body += `<h3>Equipados (protegidos)</h3><p>Peças equipadas não aparecem para venda. Para vender, tire-as na mochila primeiro.</p>${eq.map((id) => itemRow(id, 1, '<span class="tag eq">🔒 equipado</span>')).join('')}`
  }
  showModal(`<div class="sheet shop">${closeX}<div class="npc-head"><span data-sprite="merchant"></span><div><h2>Banca da Odete</h2><p>“${st.shopTab === 'buy' ? 'Poções frescas e peças honestas. Olha antes de levar!' : 'Pago metade do preço de banca. Coisa equipada eu não pego.'}”</p></div></div>
    ${intro}<div class="purse">${icon('item_ouro')} <b>${c.gold}</b> de ouro</div>${tabs}${body}${sheetFoot()}</div>`, 'shop')
  for (const s of $('modal').querySelectorAll<HTMLElement>('[data-sprite]')) s.appendChild(scene.still(s.dataset.sprite!, 'idle0', 2))
}

// ------------------------------------------------------------------ quadro de caças
const previews = new Map<string, HTMLCanvasElement>()
function regionPreview(r: RegionId) {
  const k = r + (st.char?.regions.includes(patrolKey(r)) ? ':p' : ':f')
  let c = previews.get(k)
  if (!c) {
    const m = MAPS[REGIONS[r].map]
    let s = 3
    const rand = () => ((s = (s * 16807) % 2147483647) / 2147483647)
    const enc = encounterFor(r, rand, { first: !st.char?.regions.includes(patrolKey(r)), level: st.char?.level ?? 10 })
    c = scene.snapshot(m.id, [
      { sprite: LOOKS[st.char?.look ?? 'violeta'].sprite, x: m.hero[0], y: m.hero[1], ally: true },
      { sprite: 'warrior', x: m.ally[0], y: m.ally[1], ally: true },
      ...enc.enemies.map((u) => ({ sprite: u.sprite, x: u.x, y: u.y })),
    ])
    previews.set(k, c)
  }
  return c
}
function openHunts(fromScout = false) {
  const c = st.char
  if (!c) return
  let html = ''
  if (!st.hunt) {
    html = `<h2>Quadro de caçadas</h2><p>${fromScout ? '“Escolha para onde ir. Eu marco o caminho no portão.” — Vesna' : 'O portão leva às trilhas da região. Escolha um destino.'}</p>
      ${REGION_ORDER.map((r) => {
        const d = REGIONS[r]
        const open = c.regions.includes(r)
        const won = c.regions.includes(patrolKey(r))
        const warn = open && r !== 'cripta' && c.level < d.levels[0] - 1 ? ' · <span class="warn">acima do seu nível</span>' : ''
        return `<button class="row region ${open ? 'tap' : 'locked'}${r === 'cripta' && tutStep() ? ' pulse' : ''}" ${open ? `data-act="huntSel" data-arg="${r}"` : 'disabled'}>
          <div class="grow"><b>${esc(d.name)} ${won ? '<span class="tag eq">vencida</span>' : open ? '<span class="tag">nova</span>' : '<span class="tag lock">bloqueada</span>'}</b>
          <small>Níveis ${d.levels.join('–')}${warn} · ${open ? esc(d.blurb) : esc(d.discover)}</small></div>${open ? '<span class="chev">›</span>' : ''}</button>`
      }).join('')}
      ${st.coop ? `<h3>Com um amigo</h3><div class="inrow"><input id="joinCode" maxlength="6" placeholder="Código da sala" autocapitalize="characters"><button class="btn alt" data-act="coopJoin">Entrar</button></div>` : ''}`
  } else {
    const r = st.hunt, d = REGIONS[r]
    const won = c.regions.includes(patrolKey(r))
    const drops = regionDrops(r)
    const dropRow = (id: string, label: string, keyId: string) => `<button class="drop ${ITEMS[id].rarity} ${st.dropOpen === keyId ? 'open' : ''}" data-act="drop" data-arg="${keyId}">${icon('item_' + id)}<span class="grow"><b>${esc(ITEMS[id].name)}</b><small>${label}</small>${st.dropOpen === keyId ? `<small class="eff">${esc(ITEMS[id].desc)}</small>` : ''}</span></button>`
    const guaranteed = Object.entries(d.firstClear.items).map(([id, q]) => dropRow(id, won ? 'já recebida na primeira vitória' : `garantida na primeira vitória${q > 1 ? ' ×' + q : ''}`, 'g:' + id)).join('')
      + d.firstClear.learn.map((s) => `<div class="drop">${icon(SPELLS[s].icon)}<span class="grow"><b>${esc(SPELLS[s].name)}</b><small>magia nova · garantida na primeira vitória</small></span></div>`).join('')
      + (d.firstClear.gold ? `<div class="drop">${icon('item_ouro')}<span class="grow"><b>+${d.firstClear.gold} de ouro</b><small>bônus da primeira vitória</small></span></div>` : '')
      + (d.next ? `<div class="drop">${icon('item_xp')}<span class="grow"><b>Revela ${esc(REGIONS[d.next].name)}</b><small>e libera a patrulha desta região</small></span></div>` : `<div class="drop">${icon('item_xp')}<span class="grow"><b>Libera a patrulha</b><small>última região desta etapa</small></span></div>`)
    const chance = drops.map((x) => dropRow(x.item, `${x.chance >= 1 ? 'sempre cai' : Math.round(x.chance * 100) + '%'}${x.qty > 1 ? ' · ×' + x.qty : ''} · ${x.from}`, 'c:' + x.item + ':' + x.from)).join('')
    const tutor = r === 'cripta' && tutStep() === 'caca'
    html = `<button class="back" data-act="huntBack">‹ Destinos</button><h2>${esc(d.name)}</h2>
      ${tutor ? `<div class="coachbox"><span data-sprite="warrior"></span><p><b>Lia:</b> “Esqueletos rachados na ponte. Eu vou na frente; você ataca de longe. A primeira vitória rende ${d.firstClear.gold} de ouro, a Lança de Gelo e o Cajado do Sino.”</p></div>` : ''}
      <div class="preview" id="preview"></div>
      <div class="stats"><div class="stat"><small>Nível recomendado</small>${r === 'cripta' && c.level < d.levels[0]
        ? `<b>1–${d.levels[1]}</b><small>esqueletos rachados abaixo do nível ${d.levels[0]}</small>`
        : `<b>${d.levels.join('–')}</b>${c.level < d.levels[0] - 1 ? '<small class="warn">você está no nível ' + c.level + '</small>' : ''}`}</div><div class="stat"><small>Descoberta</small><b class="sm">${esc(d.discover)}</b></div></div>
      <p>${esc(d.blurb)}</p>
      <h3>Criaturas</h3>${d.creatures.map((id) => { const e = ENEMIES[id]; return `<div class="row creature"><span data-sprite="${e.sprite}"></span><div class="grow"><b>${esc(e.name)}${e.boss ? ' <span class="tag boss">chefe</span>' : ''}</b><small>${esc(e.hint)}</small></div></div>` }).join('')}
      <h3>Recompensas garantidas</h3><div class="drops">${guaranteed}</div>
      <h3>Saque das criaturas</h3><p class="muted">Toque num item para ver o efeito. A chance vale para cada criatura derrotada.</p><div class="drops">${chance}</div>
      <div class="btns sticky"><button class="btn big${tutor ? ' pulse' : ''}" data-act="huntGo" data-arg="${r}">Iniciar caça</button>${won ? `<button class="btn blue" data-act="huntPatrol" data-arg="${r}">Patrulhar</button>` : ''}${st.coop && !tutor ? `<button class="btn alt" data-act="coopCreate" data-arg="${r}">Em grupo</button>` : ''}<button class="btn alt" data-act="close">Fechar</button></div>`
  }
  showModal(`<div class="sheet hunts">${closeX}${html}${st.hunt ? '' : sheetFoot()}</div>`, 'hunts')
  for (const s of $('modal').querySelectorAll<HTMLElement>('[data-sprite]')) s.appendChild(scene.still(s.dataset.sprite!, 'idle0', 1))
  const pv = $('preview')
  if (pv && st.hunt) pv.appendChild(regionPreview(st.hunt))
}

// ------------------------------------------------------------------ resultado
function rewardHtml(rw: Reward) {
  const lines: string[] = []
  if (rw.already) lines.push('<p>Recompensa desta caçada já registrada na sua ficha.</p>')
  else {
    lines.push(`<div class="reward">${icon('item_xp')} +${rw.xp} XP${rw.levelUps ? ` · <b>subiu para o nível ${rw.level}!</b>` : ''}</div>`)
    lines.push(`<div class="reward">${icon('item_ouro')} +${rw.gold} de ouro</div>`)
  }
  for (const [id, q] of Object.entries(rw.items)) lines.push(`<div class="reward ${ITEMS[id].rarity}">${icon('item_' + id)} <span class="grow">${esc(ITEMS[id].name)}${q > 1 ? ' ×' + q : ''}${ITEMS[id].slot ? `<small>${esc(ITEMS[id].desc)}</small>` : ''}</span>${ITEMS[id].slot && st.char?.inventory[id] ? `<button class="btn alt sm" data-act="compare" data-arg="${id}">Comparar</button>` : ''}</div>`)
  for (const s of rw.learned) lines.push(`<div class="reward">${icon(SPELLS[s].icon)} Nova magia: <b>${esc(SPELLS[s].name)}</b></div>`)
  for (const r of rw.regions) lines.push(`<div class="reward">${icon('item_xp')} Liberado: <b>${esc(regionName(r))}</b></div>`)
  return lines.join('')
}

function openResult(res: NonNullable<RoomState['result']>, region: RegionId | null) {
  const r = st.room
  const host = !r || r.hostId === st.me
  const rw = res.rewards[st.me]
  const reg = REGIONS[region ?? 'cripta']
  const partner = Object.entries(res.rewards).find(([pid]) => pid !== st.me)
  let html = ''
  if (res.status === 'victory') {
    html += `<h2>Vitória!</h2><p>${esc(reg.name)} está limpa por agora.</p>`
    if (rw) html += rewardHtml(rw)
    if (partner) html += `<p>${esc(partner[1].name)} recebeu as próprias recompensas (+${partner[1].xp} XP).</p>`
    if (rw?.first && region === 'cripta' && st.char?.tutorial === 'odete') html += `<p>A patrulha da Cripta foi liberada: fica para depois. Agora a Lia quer te apresentar alguém na vila.</p>`
    else if (rw?.first && region === 'cripta') html += `<p>Equipe o <b>Cajado do Sino</b> e prepare a <b>Lança de Gelo</b> no grimório.</p>`
    if (res.story && host && r) {
      html += `<h3>O sino da cripta</h3><p>O sino ainda vibra depois da luta. A escolha fica na sua campanha.</p>
        <div class="choice"><button data-act="story" data-arg="tocar"><b>Tocar o sino</b><small>Mais esqueletos nas patrulhas, +25% XP</small></button>
        <button data-act="story" data-arg="silenciar"><b>Silenciar o sino</b><small>Patrulhas mais calmas</small></button></div>`
    } else if (res.story) html += `<p>O anfitrião está decidindo o destino do sino…</p>`
  } else if (res.retreat) {
    html += `<h2>Você recuou</h2><p>Nada foi perdido além das poções usadas. A vila fica logo depois do portão.</p>`
  } else {
    html += tutStep() === 'caca' && region === 'cripta'
      ? `<h2>Derrota</h2><p>Os esqueletos foram mais rápidos desta vez. Nada se perdeu.</p><div class="coachbox"><p><b>Lia:</b> “Fica atrás de mim e acerta de longe; se a vida baixar, beba uma poção. Eles voltaram mais rachados, vamos de novo!”</p></div>`
      : `<h2>Derrota</h2><p>Seu progresso está salvo. Volte à vila, compre poções ou troque o equipamento antes de tentar de novo.</p>`
  }
  const tutorialRun = region === 'cripta' && !!st.char?.tutorial && (st.char.tutorial === 'caca' || (st.char.tutorial === 'odete' && !!rw?.first))
  const btns: string[] = []
  if (r && tutorialRun && host && r.kind === 'solo') {
    // primeira caça: só o próximo passo do tutorial
    btns.push(res.status === 'victory' ? `<button class="btn big pulse" data-act="leave">Voltar à vila</button>` : `<button class="btn big pulse" data-act="next">Tentar novamente</button><button class="btn alt" data-act="leave">Voltar à vila</button>`)
  } else if (r && !(res.story && host)) {
    btns.push(`<button class="btn big" data-act="leave">Voltar à vila</button>`)
    if (host) btns.push(`<button class="btn" data-act="next">${res.status === 'victory' ? 'Caçar novamente' : 'Tentar de novo'}</button>`)
    if (host && r.kind === 'solo' && unlockedPatrol(region ?? 'cripta') && res.status === 'victory') btns.push(`<button class="btn blue" data-act="patrol">Patrulhar</button>`)
    if (!host) btns.push('<p>O anfitrião escolhe a próxima caçada.</p>')
  }
  if (!r) btns.push(`<button class="btn alt" data-act="close">Fechar</button>`)
  showModal(`<div class="sheet ${res.status}">${r ? '' : closeX}${html}<div class="btns">${btns.join('')}</div></div>`, 'result')
}

function openPatrolSummary(s: PatrolSummary) {
  const items = Object.entries(s.items)
  showModal(`<div class="sheet victory">${closeX}<h2>Patrulha encerrada</h2>${s.reason ? `<p>${esc(s.reason)}</p>` : `<p>De volta à vila depois de patrulhar ${esc(REGIONS[s.region ?? 'cripta'].name)}. Tudo já está na sua ficha.</p>`}
    <div class="stats">
      <div class="stat"><small>Incursões</small><b>${s.incursions}</b></div>
      <div class="stat"><small>Vitórias</small><b>${s.wins}</b></div>
      <div class="stat"><small>Experiência</small><b>+${s.xp} XP</b></div>
      <div class="stat"><small>Ouro</small><b>+${s.gold}</b></div>
    </div>
    ${s.levelUps ? `<p><b>Subiu ${s.levelUps} nível${s.levelUps > 1 ? 'is' : ''}!</b></p>` : ''}
    <h3>Itens</h3>${items.length ? items.map(([id, q]) => itemRow(id, q, ITEMS[id].slot && st.char?.inventory[id] ? `<button class="btn alt sm" data-act="compare" data-arg="${id}">Comparar</button>` : '')).join('') : '<p>Nenhum item desta vez.</p>'}
    <div class="btns"><button class="btn blue" data-act="patrolAgain" data-arg="${s.region ?? 'cripta'}">Patrulhar de novo</button><button class="btn alt" data-act="dismissPatrol">Ficar na vila</button></div></div>`, 'patrol')
}

// ------------------------------------------------------------------ grupo
function openChat() {
  st.panel = 'chat'
  $('modal').hidden = false
  renderChatPanel(true)
}
function renderChatPanel(focus = false) {
  const r = st.room
  const prevInput = ($('chatInput') as HTMLInputElement | null)?.value ?? ''
  const coop = r?.kind === 'coop'
  const invite = r?.code ? `${location.origin}${location.pathname}?sala=${r.code}` : ''
  let head = ''
  if (!coop) {
    head = `<p>${st.mode === 'village' ? 'Na vila você caça sozinho com a Lia ou em grupo.' : 'Na caçada solo, a Lia acompanha você e comenta a luta.'}</p>
      ${st.coop ? `<h3>Jogar com um amigo</h3><p>No quadro de caçadas, escolha um destino e toque em <b>Caçar em grupo</b>. Cada um entra com a própria ficha; o segundo jogador ocupa a vaga da Lia.</p>
      <div class="inrow" style="margin-top:10px"><input id="joinCode" maxlength="6" placeholder="Código da sala" autocapitalize="characters"><button class="btn alt" data-act="coopJoin">Entrar</button></div>`
      : '<p>O cooperativo precisa do servidor (npm run dev). Esta prévia roda o jogo solo no navegador.</p>'}`
  } else {
    const members = [r.hostId, r.guestId].filter(Boolean).map((pid) => `${esc(r.names[pid!] ?? '?')}${pid === r.hostId ? ' (anfitrião)' : ''}${r.online[pid!] ? '' : ' · offline'}`).join(' · ')
    head = `<div class="row"><div class="grow"><small>Sala privada · ${esc(REGIONS[r.region ?? 'cripta'].name)}</small><div class="code">${r.code}</div><small>${members}</small></div><button class="btn" data-act="copy">Copiar convite</button></div>
      <p style="word-break:break-all;font-size:12px">${esc(invite)}</p>`
  }
  const msgs = (r?.chat ?? []).slice(-40).map((m) => `<div class="msg ${m.kind}${m.pid === st.me ? ' mine' : ''}">${m.kind === 'system' ? esc(m.text) : `<b>${esc(m.who)}:</b> ${esc(m.text)}`}</div>`).join('')
  const input = coop
    ? `<div class="inrow"><input id="chatInput" maxlength="200" placeholder="Mensagem para a sala" value="${esc(prevInput)}"><button class="btn" data-act="sendChat">Enviar</button></div>
       <div class="btns"><button class="btn alt" data-act="markMode">Marcar casa</button><button class="btn alt" data-act="coopLeave">Sair da sala</button></div>
       <p>Dica: segure o dedo numa casa para marcá-la.</p>`
    : ''
  $('modal').innerHTML = `<div class="sheet">${closeX}<h2>Grupo</h2>${head}${r ? `<div class="msgs" id="msgs">${msgs}</div>` : ''}${input}${sheetFoot()}</div>`
  const box = $('msgs')
  if (box) box.scrollTop = box.scrollHeight
  st.chatSeen = r?.chat.at(-1)?.id ?? 0
  $('chatBadge').hidden = true
  const inp = $('chatInput') as HTMLInputElement | null
  if (inp && (focus || document.activeElement === document.body)) { inp.focus(); inp.setSelectionRange(inp.value.length, inp.value.length) }
}
function sendChat() {
  const inp = $('chatInput') as HTMLInputElement | null
  if (!inp || !inp.value.trim()) return
  send({ t: 'chat', text: inp.value })
  inp.value = ''
}
async function copyInvite() {
  const r = st.room
  if (!r?.code) return
  const link = `${location.origin}${location.pathname}?sala=${r.code}`
  try { await navigator.clipboard.writeText(link); toast('Convite copiado') } catch { toast(link) }
}
function openName() {
  const c = st.char
  showModal(`<div class="sheet"><h2>Seu herói</h2><p>Você entra com a sua própria ficha. Quer dar outro nome a ele nesta sala?</p>
    <div class="inrow"><input id="nameInput" maxlength="16" value="${esc(c?.name === 'Zarathos' && st.room?.guestId === st.me ? 'Zarathos II' : c?.name ?? '')}"><button class="btn" data-act="saveName">Salvar</button></div>
    <div class="btns"><button class="btn alt" data-act="close">Manter</button></div></div>`, 'name')
}

if (import.meta.env.DEV) Object.assign(window, { __mds: { scene, st, vil, send: (m: ClientMsg) => send(m), cellCss: (x: number, y: number) => scene.cellCss(x, y) } })

void main()
