import './styles.css'
import { Scene } from './game/scene.ts'
import { connect, type Transport, type ServerMsg } from './net/transport.ts'
import { SPELLS, ITEMS, REGIONS, PREPARED_SLOTS, MAGE_SPELLS, xpToNext, effectiveStats, type Character, type SpellId } from '../../shared/data.ts'
import type { RoomState, ChatMsg, Reward, PatrolSummary, ClientMsg } from '../../shared/hub.ts'
import { current, reachable, pathTo, evaluate, rangeCells, areaCells, unitAt, key, dist, foesOf, type Battle, type Unit, type XY, type Ev } from '../../shared/rules.ts'
import { N, cellCenter as cellCenterOf } from '../../shared/layout.ts'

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

interface Sel { spell: SpellId | null; target: XY | null; showRange: boolean; move: { x: number; y: number; path: XY[] } | null; inspect: string | null; markMode: boolean }
const st = {
  room: null as RoomState | null,
  me: '',
  char: null as Character | null,
  coop: false,
  sel: { spell: 'tempestade', target: null, showRange: false, move: null, inspect: null, markMode: false } as Sel,
  turnKey: '',
  dismissed: '',
  panel: null as null | 'sheet' | 'chat' | 'result' | 'patrol' | 'name',
  tab: 'ficha' as 'ficha' | 'equip' | 'grimorio',
  chatSeen: 0,
  busy: false,
  askedName: false,
}

const scene = new Scene()
let net: Transport
let chain = Promise.resolve()
let backlog = 0

// ------------------------------------------------------------------ início
async function main() {
  ;($('portraitImg') as HTMLImageElement).src = ASSET + 'portrait.png'
  await scene.init($('board'))
  scene.onTap = onTap
  scene.onLongPress = (c) => { if (st.room?.kind === 'coop') { send({ t: 'mark', x: c[0], y: c[1] }); toast('Casa marcada para o parceiro') } }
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
  window.addEventListener('resize', () => { scene.layout(); positionTip() })
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && st.panel) closePanel()
    if (e.key === 'Enter' && !st.panel && isMyTurn()) onConfirm()
  })
}

function send(m: ClientMsg) { net?.send(m) }

function onMessage(m: ServerMsg) {
  if (m.t === 'welcome') {
    store.set(TOKEN_KEY, m.token)
    st.me = m.pid
    st.char = m.character
    st.coop = m.coop
    render()
  } else if (m.t === 'char') {
    st.char = m.character
    render()
    if (st.panel === 'sheet') openSheet(st.tab)
  } else if (m.t === 'room') {
    enqueue(m.room, m.events ?? [])
  } else if (m.t === 'error') {
    toast(m.msg, true)
  } else if (m.t === 'notice') {
    toast(m.msg)
  }
}

function enqueue(room: RoomState, events: Ev[]) {
  backlog++
  chain = chain.then(async () => {
    const prev = st.room
    scene.hostId = room.hostId
    if (!prev || (prev.battle.id !== room.battle.id && !events.some((e) => e.k === 'start')) || prev.id !== room.id) scene.sync(room.battle)
    scene.speed = backlog > 2 ? 3 : backlog > 1 ? 1.6 : 1
    if (events.some((e) => e.k !== 'say' && e.k !== 'mark')) { scene.setHighlights({}); hideTip() }
    st.room = { ...room, battle: prev?.battle ?? room.battle }
    // aba em segundo plano: requestAnimationFrame para, então aplica o estado sem animar
    if (document.hidden) { for (const e of events) onEvent(e) }
    else await scene.play(events, room.battle)
    st.room = room
    scene.sync(room.battle)
    backlog--
    if (inviteCode && room.kind === 'coop') {
      inviteCode = null
      const u = new URL(location.href)
      u.searchParams.delete('sala')
      history.replaceState(null, '', u)
    }
    afterState(events)
  }).catch((e) => { backlog = Math.max(0, backlog - 1); console.error(e) })
}

function onEvent(e: Ev) {
  if (e.k === 'say') setChatLine({ who: e.who, text: e.text, kind: e.kind } as ChatMsg)
  if (e.k === 'end' && st.room?.patrol.on) toast(e.status === 'victory' ? 'Incursão vencida! Coletando recompensas…' : 'O mago caiu. Patrulha interrompida.')
}

// ------------------------------------------------------------------ estado derivado
const battle = (): Battle | null => st.room?.battle ?? null
const mine = (): Unit | undefined => battle()?.units.find((u) => u.owner === st.me)
function patrolControls() {
  const r = st.room
  return !!r && r.kind === 'solo' && r.patrol.on && r.patrol.takeover !== 'manual'
}
function isMyTurn() {
  const b = battle()
  if (!b || b.status !== 'active' || backlog > 0) return false
  const u = current(b)
  return !!u && u.owner === st.me && !patrolControls()
}
const unlockedPatrol = () => !!st.char?.regions.includes('cripta_patrulha')

function afterState(events: Ev[]) {
  const b = battle()!
  const tk = `${b.id}:${b.round}:${b.turn}`
  if (isMyTurn() && tk !== st.turnKey) {
    st.turnKey = tk
    const me = mine()!
    if (!st.sel.spell || !(me.spells.includes(st.sel.spell) || me.basic === st.sel.spell)) st.sel.spell = me.spells.includes('tempestade') ? 'tempestade' : me.spells[0] ?? me.basic
    st.sel.move = null
    st.sel.showRange = false
    st.sel.target = autoTarget(st.sel.spell)
    // a magia mantida do turno anterior ficou sem alvo? tenta as outras preparadas
    if (!st.sel.target) for (const sp of [...me.spells, me.basic]) { const t = autoTarget(sp); if (t) { st.sel.spell = sp; st.sel.target = t; break } }
  } else if (isMyTurn()) {
    // ainda no mesmo turno (depois de andar): mantém a mira se continuar válida
    const me = mine()!
    if (st.sel.spell && (!st.sel.target || !evaluate(b, me, st.sel.spell, st.sel.target[0], st.sel.target[1]).ok)) st.sel.target = autoTarget(st.sel.spell)
    st.sel.move = null
  }
  if (st.room?.kind === 'coop' && st.char && !st.askedName && st.room.guestId === st.me && st.char.name === st.room.names[st.room.hostId]) {
    st.askedName = true
    openName()
  }
  if (events.some((e) => e.k === 'end') && !st.room?.patrol.on) st.dismissed = ''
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

// ------------------------------------------------------------------ toques no tabuleiro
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
  const s = st.sel.spell ? SPELLS[st.sel.spell] : null
  if (st.sel.move && st.sel.move.x === x && st.sel.move.y === y) return onConfirm()
  if (u && u.team !== me.team) {
    st.sel.move = null
    if (!s || s.target === 'ally') { st.sel.spell = me.basic; }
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
    if (node && node.d > 0) {
      st.sel.move = { x, y, path: pathTo(reach!, x, y)! }
    } else if (s && s.target === 'cell' && dist(me.x, me.y, x, y) <= s.range) {
      st.sel.move = null
      st.sel.target = [x, y]
    } else {
      st.sel.move = null
      hint(b.moved ? 'Você já andou neste turno' : 'Casa fora do alcance de movimento')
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
  if (!st.sel.spell) { send({ t: 'act', a: { type: 'end' } }); return }
  const t = st.sel.target
  if (!t) return hint('Escolha um alvo no tabuleiro')
  const ev = evaluate(b, me, st.sel.spell, t[0], t[1])
  if (!ev.ok) return hint(ev.reason ?? 'Alvo inválido')
  send({ t: 'act', a: { type: 'cast', spell: st.sel.spell, x: t[0], y: t[1] } })
}

function selectSpell(id: SpellId) {
  if (!isMyTurn()) { toast(SPELLS[id].name + ': ' + SPELLS[id].desc); return }
  if (st.sel.spell === id) { st.sel.spell = null; st.sel.target = null }
  else { st.sel.spell = id; st.sel.target = autoTarget(id); st.sel.move = null; st.sel.showRange = true }
  render()
}

// ------------------------------------------------------------------ desenho da interface
function render() {
  const r = st.room, b = battle()
  if (!r || !b) return
  const cur = current(b)
  const me = mine()
  const my = isMyTurn()

  // cabeçalho
  const badge = $('turn')
  let bt = 'SEU TURNO', bc = ''
  if (b.status === 'lobby') { bt = r.code ? 'SALA ' + r.code : 'SALA'; bc = 'wait' }
  else if (b.status === 'victory') { bt = 'VITÓRIA'; bc = r.patrol.on ? 'patrol' : '' }
  else if (b.status === 'defeat') { bt = 'DERROTA'; bc = 'enemy' }
  else if (patrolControls()) { bt = 'PATRULHANDO'; bc = 'patrol' }
  else if (cur?.owner === st.me) { bt = 'SEU TURNO' }
  else if (cur?.team === 'enemy') { bt = 'TURNO INIMIGO'; bc = 'enemy' }
  else if (cur) { bt = 'TURNO DE ' + cur.name.toUpperCase(); bc = 'wait' }
  badge.textContent = bt
  badge.className = 'badge ' + bc
  const pill = $('pill')
  pill.hidden = true
  pill.className = 'pill'
  if (r.kind === 'solo' && r.hostId === st.me && unlockedPatrol()) {
    if (!r.patrol.on) { pill.hidden = false; pill.textContent = '▶ Patrulhar'; pill.dataset.act = 'patrol' }
    else if (r.patrol.takeover === 'manual') { pill.hidden = false; pill.textContent = '↩ Devolver à patrulha'; pill.className = 'pill on'; pill.dataset.act = 'resume' }
  }

  // chat
  const last = r.chat.at(-1)
  if (last) setChatLine(last)
  const unread = r.chat.filter((m) => m.kind === 'player' && m.pid !== st.me && m.id > st.chatSeen).length
  const cb = $('chatBadge')
  cb.hidden = !unread || st.panel === 'chat'
  cb.textContent = String(unread)
  if (st.panel === 'chat') st.chatSeen = r.chat.at(-1)?.id ?? 0

  // cartão do herói
  const ch = st.char
  const es = ch ? effectiveStats(ch) : null
  const hp = me ? me.hp : es?.hpMax ?? 0, hpMax = me ? me.hpMax : es?.hpMax ?? 1
  const mp = me ? me.mp : es?.mpMax ?? 0, mpMax = me ? me.mpMax : es?.mpMax ?? 1
  $('heroName').textContent = ch?.name ?? me?.name ?? ''
  $('heroSub').textContent = `Mago · Nv. ${ch?.level ?? me?.level ?? ''}`
  $('hpFill').style.width = (100 * hp) / hpMax + '%'
  $('mpFill').style.width = (100 * mp) / mpMax + '%'
  $('hpTxt').textContent = `${hp} / ${hpMax}`
  $('mpTxt').textContent = `${mp} / ${mpMax}`

  // barra de ações ou da patrulha
  const patrolBar = patrolControls()
  $('actions').hidden = patrolBar
  $('patrolbar').hidden = !patrolBar
  if (patrolBar) renderPatrol(r)
  else renderActions(r, b, me, my)

  // destaques
  if (my && me && backlog === 0) {
    const h: Parameters<typeof scene.setHighlights>[0] = {}
    if (st.sel.move) {
      const reach = reachable(b, me)
      h.reach = [...reach.values()].filter((n) => n.d > 0).map((n) => [n.x, n.y] as XY)
      h.path = st.sel.move.path.slice(0, -1)
      h.move = [st.sel.move.x, st.sel.move.y]
    } else if (st.sel.spell) {
      const s = SPELLS[st.sel.spell]
      if (st.sel.showRange) h.range = rangeCells(me, st.sel.spell)
      if (st.sel.target) {
        if (s.target === 'ally') h.ally = [st.sel.target]
        else h.aoe = s.area ? areaCells(st.sel.spell, st.sel.target[0], st.sel.target[1]) : [st.sel.target]
      }
    }
    scene.setHighlights(h)
  } else if (backlog === 0) scene.setHighlights({})

  // modais automáticos
  if (!st.panel || st.panel === 'result' || st.panel === 'patrol') {
    if (r.patrolDone) openPatrolSummary(r.patrolDone)
    else if (r.result && !r.patrol.on && st.dismissed !== b.id) openResult()
    else if (st.panel === 'result' || st.panel === 'patrol') closePanel(false)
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
    btn.className = 'skill' + (st.sel.spell === id && my ? ' sel' : '') + (s.basic ? ' basic' : '') + (me && me.mp < s.cost ? ' off' : '')
    btn.title = `${s.name} — ${s.desc}`
    btn.setAttribute('aria-label', s.name)
    btn.innerHTML = `<img alt="" src="${ASSET}${s.icon}.png">` + (s.cost ? `<span class="cost">${s.cost}</span>` : '')
    btn.onclick = () => selectSpell(id)
    skills.appendChild(btn)
  }
  const name = $('spellName'), meta = $('spellMeta'), btn = $<HTMLButtonElement>('confirm')
  btn.className = 'confirm'
  btn.disabled = false
  if (b.status === 'lobby') {
    name.textContent = 'Sala cooperativa'
    meta.innerHTML = r.guestId ? `${esc(r.names[r.guestId] ?? 'Parceiro')} está na vaga da Lia.` : `Código <b>${r.code}</b> · toque em Grupo para convidar`
    btn.textContent = r.hostId === st.me ? 'Começar' : 'Aguarde'
    btn.disabled = r.hostId !== st.me
    return
  }
  if (b.status !== 'active') {
    name.textContent = b.status === 'victory' ? 'Cripta limpa' : 'A ponte caiu'
    meta.textContent = r.hostId === st.me ? (unlockedPatrol() && r.kind === 'solo' ? 'Nova incursão ou Patrulhar' : 'Pronto para a próxima incursão') : 'Aguardando o anfitrião'
    btn.textContent = b.status === 'victory' ? 'Nova incursão' : 'Tentar de novo'
    btn.disabled = r.hostId !== st.me || !!r.result?.story
    return
  }
  if (my && st.sel.move) {
    name.textContent = 'Mover'
    meta.textContent = `${st.sel.move.path.length} casa(s) · toque de novo para confirmar`
    btn.textContent = 'Mover'
    btn.className = 'confirm move'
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
    } else if (s.effect !== 'shield' && s.area) {
      info += ` · ${ev.targets.length} alvo${ev.targets.length > 1 ? 's' : ''}`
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
  stop.textContent = r.patrol.stopAfter ? 'Termina após esta incursão ✓' : 'Encerrar após esta incursão'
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
  const me = mine()
  const s = st.sel.spell ? SPELLS[st.sel.spell] : null
  const d = me ? dist(me.x, me.y, u.x, u.y) : 0
  const extra = [u.frozen ? 'congelado' : '', u.shield ? `escudo ${u.shield}` : '', u.team === 'enemy' && me && s && s.target !== 'ally' ? (d <= s.range ? `ao alcance (${d})` : `fora de alcance (${d}/${s.range})`) : ''].filter(Boolean).join(' · ')
  el.className = 'tip' + (u.team === 'ally' ? ' ally' : '')
  el.innerHTML = `<b>${esc(u.name)}${u.kind !== 'enemy' ? '' : ''}</b><div class="tbar"><i style="width:${(100 * u.hp) / u.hpMax}%"></i></div><small>Vida ${u.hp}/${u.hpMax} · ATQ ${u.atk} · DEF ${u.def}${extra ? '<br>' + extra : ''}</small>`
  el.hidden = false
  positionTip()
}
function positionTip() {
  if (!tipUnit) return
  const p = scene.unitScreen(tipUnit)
  const el = $('tip')
  if (!p) return hideTip()
  const bw = $('board').clientWidth
  el.style.left = Math.max(75, Math.min(bw - 75, p.x)) + 'px'
  el.style.top = Math.max(70, p.y - 40 * scene.scale) + 'px'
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
  $('confirm').onclick = onConfirm
  $('portrait').onclick = () => openSheet('ficha')
  $('chat').onclick = () => openChat()
  $('pill').onclick = () => send({ t: 'patrol', cmd: $('pill').dataset.act === 'resume' ? 'resume' : 'start' })
  $('ptake').onclick = () => send({ t: 'patrol', cmd: 'takeover' })
  $('pstop').onclick = () => send({ t: 'patrol', cmd: st.room?.patrol.stopAfter ? 'cancelStop' : 'stopAfter' })
  $('modal').addEventListener('click', (e) => {
    const t = e.target as HTMLElement
    if (t === $('modal') && st.panel !== 'name') return closePanel()
    const a = t.closest<HTMLElement>('[data-act]')
    if (!a) return
    const act = a.dataset.act!
    const arg = a.dataset.arg ?? ''
    switch (act) {
      case 'close': return closePanel()
      case 'tab': return openSheet(arg as typeof st.tab)
      case 'equip': return send({ t: 'equip', item: arg })
      case 'prep': return togglePrepared(arg as SpellId)
      case 'next': closePanel(); return send({ t: 'next' })
      case 'patrol': closePanel(); return send({ t: 'patrol', cmd: 'start' })
      case 'story': return send({ t: 'story', choice: arg as 'tocar' | 'silenciar' })
      case 'sheet': return openSheet('equip')
      case 'dismissPatrol': return closePanel(true)
      case 'coopCreate': return send({ t: 'coop', cmd: 'create' })
      case 'coopJoin': { const v = ($('joinCode') as HTMLInputElement).value; if (v.trim()) send({ t: 'coop', cmd: 'join', code: v }); return }
      case 'coopLeave': return send({ t: 'coop', cmd: 'leave' })
      case 'copy': return copyInvite()
      case 'markMode': closePanel(); st.sel.markMode = true; $('hint').hidden = false; $('hint').textContent = 'Toque numa casa para marcar para o parceiro'; return
      case 'sendChat': return sendChat()
      case 'saveName': { const v = ($('nameInput') as HTMLInputElement).value; send({ t: 'rename', name: v }); return closePanel() }
      case 'rename': return openName()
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

function showModal(html: string, panel: typeof st.panel) {
  st.panel = panel
  const m = $('modal')
  m.innerHTML = html
  m.hidden = false
}
function closePanel(markDismissed = true) {
  if (st.panel === 'result' && markDismissed && st.room) st.dismissed = st.room.battle.id
  if (st.panel === 'patrol' && st.room) st.dismissed = st.room.battle.id
  if (st.panel === 'patrol' && markDismissed) send({ t: 'patrol', cmd: 'dismiss' })
  st.panel = null
  $('modal').hidden = true
  $('modal').innerHTML = ''
  render()
}

const icon = (name: string) => `<img alt="" src="${ASSET}${name}.png">`
const itemRow = (id: string, qty: number, extra = '') => {
  const it = ITEMS[id]
  return `<div class="row ${it.rarity}">${icon('item_' + id)}<div class="grow"><b>${esc(it.name)}${qty > 1 ? ' ×' + qty : ''}</b><small>${esc(it.desc)}</small></div>${extra}</div>`
}

function openSheet(tab: typeof st.tab) {
  st.tab = tab
  const c = st.char
  if (!c) return
  const es = effectiveStats(c)
  const inBattle = st.room?.battle.status === 'active'
  const tabs = `<div class="tabs">${(['ficha', 'equip', 'grimorio'] as const).map((t) => `<button data-act="tab" data-arg="${t}" class="${t === tab ? 'on' : ''}">${{ ficha: 'Ficha', equip: 'Equipamentos', grimorio: 'Grimório' }[t]}</button>`).join('')}</div>`
  let body = ''
  if (tab === 'ficha') {
    const camp = st.room?.hostId === st.me ? st.room?.campaign.choices.sino : undefined
    body = `
      <div class="row">${icon('portrait')}<div class="grow"><b>${esc(c.name)}</b><small>Mago · Nível ${c.level} · ${c.gold} de ouro</small><div class="xpbar"><i style="width:${(100 * c.xp) / xpToNext(c.level)}%"></i></div><small>${c.xp} / ${xpToNext(c.level)} XP</small></div><button class="btn alt" data-act="rename">Renomear</button></div>
      <h3>Atributos</h3>
      <div class="stats">
        <div class="stat"><small>Vida</small><b>${es.hpMax}</b></div>
        <div class="stat"><small>Mana</small><b>${es.mpMax}</b></div>
        <div class="stat"><small>Ataque</small><b>${es.atk}<em>${es.atk > c.atk ? '(+' + (es.atk - c.atk) + ' equip.)' : ''}</em></b></div>
        <div class="stat"><small>Defesa</small><b>${es.def}<em>${es.def > c.def ? '(+' + (es.def - c.def) + ' equip.)' : ''}</em></b></div>
        <div class="stat"><small>Movimento</small><b>${es.mov} casas</b></div>
        <div class="stat"><small>Magias preparadas</small><b>${c.prepared.length}/${PREPARED_SLOTS}</b></div>
      </div>
      <h3>Regiões liberadas</h3>
      ${c.regions.map((r) => `<div class="row"><div class="grow"><b>${esc(REGIONS[r] ?? r)}</b></div></div>`).join('')}
      <p>Casa, plantação e chefes mundiais chegam em expansões.</p>
      ${camp ? `<h3>Campanha</h3><p>O sino da cripta foi ${camp === 'tocar' ? 'tocado' : 'silenciado'}.</p>` : ''}`
  } else if (tab === 'equip') {
    const eq = (['arma', 'armadura'] as const).map((slot) => {
      const id = c.equipment[slot]
      return id ? itemRow(id, 1, `<span class="tag eq">${slot}</span>`) : `<div class="row"><div class="grow"><b>${slot}</b><small>vazio</small></div></div>`
    }).join('')
    const inv = Object.entries(c.inventory).filter(([, q]) => q > 0)
    body = `<h3>Equipado</h3>${eq}
      <h3>Inventário</h3>
      ${inv.length ? inv.map(([id, q]) => itemRow(id, q, ITEMS[id]?.slot ? `<button class="btn" data-act="equip" data-arg="${id}">Equipar</button>` : '')).join('') : '<p>Vazio. Vença incursões para encontrar itens.</p>'}
      ${inBattle ? '<p>Mudanças de equipamento valem a partir da próxima incursão.</p>' : ''}`
  } else {
    body = `<p>Escolha até ${PREPARED_SLOTS} magias. As preparadas entram na próxima incursão; o Dardo Arcano está sempre disponível.</p>
      ${MAGE_SPELLS.map((id) => {
        const s = SPELLS[id]
        const learned = c.learned.includes(id)
        const prep = c.prepared.includes(id)
        return `<div class="row ${prep ? 'epico' : ''}">${icon(s.icon)}<div class="grow"><b>${esc(s.name)}${prep ? '<span class="tag">preparada</span>' : ''}</b><small>${learned ? `${s.cost} MP · alcance ${s.range} · ${esc(s.desc)}` : 'Ainda não aprendida'}</small></div>${learned ? `<button class="btn ${prep ? 'alt' : ''}" data-act="prep" data-arg="${id}">${prep ? 'Remover' : 'Preparar'}</button>` : ''}</div>`
      }).join('')}
      ${inBattle ? '<p>Você está em combate: a troca vale na próxima incursão.</p>' : ''}`
  }
  showModal(`<div class="sheet"><button class="x" data-act="close" aria-label="Fechar">×</button><h2>${esc(c.name)}</h2>${tabs}${body}</div>`, 'sheet')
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

function rewardHtml(rw: Reward) {
  const lines: string[] = []
  if (rw.already) lines.push('<p>Recompensa desta incursão já recebida.</p>')
  else {
    lines.push(`<div class="reward">${icon('item_xp')} +${rw.xp} XP${rw.levelUps ? ` · <b>subiu para o nível ${rw.level}!</b>` : ''}</div>`)
    lines.push(`<div class="reward">${icon('item_ouro')} +${rw.gold} de ouro</div>`)
  }
  for (const [id, q] of Object.entries(rw.items)) lines.push(`<div class="reward">${icon('item_' + id)} ${esc(ITEMS[id].name)}${q > 1 ? ' ×' + q : ''}${ITEMS[id].slot ? ` <span class="tag">${ITEMS[id].desc}</span>` : ''}</div>`)
  for (const s of rw.learned) lines.push(`<div class="reward">${icon(SPELLS[s].icon)} Nova magia: <b>${esc(SPELLS[s].name)}</b></div>`)
  for (const r of rw.regions) lines.push(`<div class="reward">${icon('item_xp')} Liberado: <b>${esc(REGIONS[r] ?? r)}</b></div>`)
  return lines.join('')
}

function openResult() {
  const r = st.room!
  const res = r.result!
  const host = r.hostId === st.me
  const rw = res.rewards[st.me]
  const partner = Object.entries(res.rewards).find(([pid]) => pid !== st.me)
  let html = ''
  if (res.status === 'victory') {
    html += `<h2>Vitória!</h2><p>Os esqueletos voltaram ao pó e a ponte é sua.</p>`
    if (rw) html += rewardHtml(rw)
    if (partner) html += `<p>${esc(partner[1].name)} recebeu +${partner[1].xp} XP.</p>`
    if (rw?.first) html += `<p>Equipe o <b>Cajado do Sino</b> e prepare a <b>Lança de Gelo</b> no grimório (toque no retrato).</p>`
    if (res.story && host) {
      html += `<h3>O sino da cripta</h3><p>O sino ainda vibra depois da luta. A escolha fica na sua campanha.</p>
        <div class="choice"><button data-act="story" data-arg="tocar"><b>Tocar o sino</b><small>Mais esqueletos nas patrulhas, +25% XP</small></button>
        <button data-act="story" data-arg="silenciar"><b>Silenciar o sino</b><small>Patrulhas mais calmas</small></button></div>`
    } else if (res.story) html += `<p>O anfitrião está decidindo o destino do sino…</p>`
  } else {
    html += `<h2>Derrota</h2><p>Os mortos tomaram a ponte. Seu progresso está salvo; tente de novo.</p>`
  }
  const btns: string[] = []
  if (host && !res.story) {
    if (r.kind === 'solo' && unlockedPatrol() && res.status === 'victory') btns.push(`<button class="btn blue" data-act="patrol">Patrulhar</button>`)
    btns.push(`<button class="btn" data-act="next">${res.status === 'victory' ? 'Nova incursão' : 'Tentar de novo'}</button>`)
  }
  if (!host) btns.push('<p>Aguardando o anfitrião iniciar a próxima incursão.</p>')
  if (rw?.first) btns.push(`<button class="btn alt" data-act="sheet">Abrir ficha</button>`)
  if (!res.story || !host) btns.push(`<button class="btn alt" data-act="close">Ver a sala</button>`)
  showModal(`<div class="sheet ${res.status}">${html}<div class="btns">${btns.join('')}</div></div>`, 'result')
}

function openPatrolSummary(s: PatrolSummary) {
  const items = Object.entries(s.items)
  showModal(`<div class="sheet victory"><h2>Patrulha encerrada</h2>${s.reason ? `<p>${esc(s.reason)}</p>` : '<p>O mago voltou da patrulha com o que coletou.</p>'}
    <div class="stats">
      <div class="stat"><small>Incursões</small><b>${s.incursions}</b></div>
      <div class="stat"><small>Vitórias</small><b>${s.wins}</b></div>
      <div class="stat"><small>Experiência</small><b>+${s.xp} XP</b></div>
      <div class="stat"><small>Ouro</small><b>+${s.gold}</b></div>
    </div>
    ${s.levelUps ? `<p><b>Subiu ${s.levelUps} nível${s.levelUps > 1 ? 'is' : ''}!</b></p>` : ''}
    <h3>Itens</h3>${items.length ? items.map(([id, q]) => itemRow(id, q)).join('') : '<p>Nenhum item desta vez.</p>'}
    <div class="btns"><button class="btn blue" data-act="patrol">Patrulhar de novo</button><button class="btn alt" data-act="dismissPatrol">Fechar</button></div></div>`, 'patrol')
}

function openChat() {
  st.panel = 'chat'
  $('modal').hidden = false
  renderChatPanel(true)
}
function renderChatPanel(focus = false) {
  const r = st.room
  if (!r) return
  const prevInput = ($('chatInput') as HTMLInputElement | null)?.value ?? ''
  const coop = r.kind === 'coop'
  const invite = r.code ? `${location.origin}${location.pathname}?sala=${r.code}` : ''
  let head = ''
  if (!coop) {
    head = `<p>Na demonstração solo, a Lia acompanha você e comenta a luta.</p>
      ${st.coop ? `<h3>Jogar com um amigo</h3><p>Crie uma sala privada e envie o convite. Cada um entra com a própria ficha; o segundo jogador ocupa a vaga da Lia.</p>
      <div class="btns"><button class="btn" data-act="coopCreate">Criar sala</button></div>
      <div class="inrow" style="margin-top:10px"><input id="joinCode" maxlength="6" placeholder="Código da sala" autocapitalize="characters"><button class="btn alt" data-act="coopJoin">Entrar</button></div>`
      : '<p>O cooperativo precisa do servidor (npm run dev). Esta prévia roda o jogo solo no navegador.</p>'}`
  } else {
    const members = [r.hostId, r.guestId].filter(Boolean).map((pid) => `${esc(r.names[pid!] ?? '?')}${pid === r.hostId ? ' (anfitrião)' : ''}${r.online[pid!] ? '' : ' · offline'}`).join(' · ')
    head = `<div class="row"><div class="grow"><small>Sala privada</small><div class="code">${r.code}</div><small>${members}</small></div><button class="btn" data-act="copy">Copiar convite</button></div>
      <p style="word-break:break-all;font-size:12px">${esc(invite)}</p>`
  }
  const msgs = r.chat.slice(-40).map((m) => `<div class="msg ${m.kind}${m.pid === st.me ? ' mine' : ''}">${m.kind === 'system' ? esc(m.text) : `<b>${esc(m.who)}:</b> ${esc(m.text)}`}</div>`).join('')
  const input = coop
    ? `<div class="inrow"><input id="chatInput" maxlength="200" placeholder="Mensagem para a sala" value="${esc(prevInput)}"><button class="btn" data-act="sendChat">Enviar</button></div>
       <div class="btns"><button class="btn alt" data-act="markMode">Marcar casa</button><button class="btn alt" data-act="coopLeave">Sair da sala</button></div>
       <p>Dica: segure o dedo numa casa para marcá-la.</p>`
    : ''
  $('modal').innerHTML = `<div class="sheet"><button class="x" data-act="close" aria-label="Fechar">×</button><h2>Grupo</h2>${head}<div class="msgs" id="msgs">${msgs}</div>${input}</div>`
  const box = $('msgs')
  box.scrollTop = box.scrollHeight
  st.chatSeen = r.chat.at(-1)?.id ?? 0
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

if (import.meta.env.DEV) Object.assign(window, { __mds: { scene, st, send: (m: ClientMsg) => send(m), cellCss: (x: number, y: number) => { const c = cellCenterOf(x, y); return scene.toCss(c.x, c.y) } } })

void main()
