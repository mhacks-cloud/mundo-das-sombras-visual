// Salas de jogo autoritativas: solo, patrulha e cooperativo. Roda no servidor (SQLite) e,
// sem servidor, dentro do navegador (prévia offline, só solo).
import { SPELLS, ITEMS, PREPARED_SLOTS, MAGE_SPELLS, addXp, demoCharacter, effectiveStats, ENEMIES, type Character, type SpellId, type Slot } from './data.ts'
import { HOLD_CELL, inBounds } from './layout.ts'
import {
  type Battle, type Ev, type Unit, applyCast, applyMove, advance, alive, animMs, checkEnd, createBattle, current, enemiesFor,
  heroUnit, liaUnit, reachable, pathTo, key,
} from './rules.ts'
import { planFor, type Intent } from './ai.ts'

export interface Player { id: string; token: string; roomId: string | null }
export interface Campaign { choices: Record<string, string> }
export interface ChatMsg { id: number; who: string; text: string; kind: 'player' | 'companion' | 'patrol' | 'system'; at: number; pid?: string }
export interface Mark { id: number; x: number; y: number; by: string; name: string; at: number }
export interface Reward { name: string; xp: number; gold: number; items: Record<string, number>; learned: SpellId[]; regions: string[]; levelUps: number; level: number; first: boolean; already?: boolean }
export interface PatrolSummary { incursions: number; wins: number; xp: number; gold: number; items: Record<string, number>; levelUps: number; reason?: string }
export interface RoomState {
  id: string
  code: string | null
  kind: 'solo' | 'coop'
  hostId: string
  guestId: string | null
  closed: boolean
  names: Record<string, string>
  online: Record<string, boolean>
  battle: Battle
  seq: number
  result: { status: 'victory' | 'defeat'; rewards: Record<string, Reward>; story: boolean } | null
  patrol: { on: boolean; takeover: 'none' | 'pending' | 'manual'; stopAfter: boolean; summary: PatrolSummary | null; reason: string }
  patrolDone: PatrolSummary | null
  chat: ChatMsg[]
  marks: Mark[]
  msgSeq: number
  campaign: Campaign
  pendingGuest: boolean
}

export interface Store {
  playerByToken(token: string): Player | null
  createPlayer(token: string): Player
  setRoom(pid: string, roomId: string | null): void
  loadCharacter(pid: string): Character | null
  saveCharacter(pid: string, c: Character): void
  loadCampaign(pid: string): Campaign
  saveCampaign(pid: string, c: Campaign): void
  /** aplica `mutate` ao personagem e grava, só se `key` nunca foi concedida a esse jogador (atômico) */
  grantOnce(pid: string, key: string, mutate: (c: Character) => void): boolean
  loadRoom(id: string): RoomState | null
  roomByCode(code: string): RoomState | null
  saveRoom(r: RoomState): void
}

export interface Conn { send(msg: unknown): void; pid?: string; roomId?: string }

export type ClientMsg =
  | { t: 'hello'; token?: string; room?: string; name?: string }
  | { t: 'act'; a: Intent }
  | { t: 'next' }
  | { t: 'patrol'; cmd: 'start' | 'takeover' | 'resume' | 'stopAfter' | 'cancelStop' | 'dismiss' }
  | { t: 'equip'; item: string }
  | { t: 'prepare'; spells: SpellId[] }
  | { t: 'chat'; text: string }
  | { t: 'mark'; x: number; y: number }
  | { t: 'coop'; cmd: 'create' | 'join' | 'leave' | 'start'; code?: string }
  | { t: 'story'; choice: 'tocar' | 'silenciar' }
  | { t: 'rename'; name: string }

export interface HubOptions { coop: boolean; rand?: () => number; delay?: (ms: number) => number; log?: (...a: unknown[]) => void }

const uid = () => (globalThis.crypto?.randomUUID ? globalThis.crypto.randomUUID() : Math.random().toString(36).slice(2) + Date.now().toString(36))
const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'

export class Hub {
  store: Store
  opts: HubOptions
  rooms = new Map<string, RoomState>()
  conns = new Set<Conn>()
  timers = new Map<string, ReturnType<typeof setTimeout>>()
  rand: () => number

  constructor(store: Store, opts: HubOptions) {
    this.store = store
    this.opts = opts
    this.rand = opts.rand ?? Math.random
  }

  // ------------------------------------------------------------ conexões
  connect(c: Conn) { this.conns.add(c) }

  disconnect(c: Conn) {
    this.conns.delete(c)
    if (!c.roomId || !c.pid) return
    const r = this.rooms.get(c.roomId)
    if (!r) return
    r.online[c.pid] = this.connsIn(r.id).some((o) => o.pid === c.pid)
    if (!this.connsIn(r.id).length) this.clearTimer(r.id)
    else { this.broadcast(r, []); this.pump(r) }
  }

  handle(c: Conn, msg: ClientMsg) {
    try {
      if (msg.t === 'hello') return this.hello(c, msg)
      if (!c.pid) throw new Error('Sessão não iniciada')
      const r = c.roomId ? this.room(c.roomId) : null
      switch (msg.t) {
        case 'act': return this.act(c, r!, msg.a)
        case 'next': return this.next(c, r!)
        case 'patrol': return this.patrolCmd(c, r!, msg.cmd)
        case 'equip': return this.equip(c, msg.item)
        case 'prepare': return this.prepare(c, msg.spells)
        case 'chat': return this.chat(c, r!, msg.text)
        case 'mark': return this.mark(c, r!, msg.x, msg.y)
        case 'coop': return this.coop(c, r!, msg.cmd, msg.code)
        case 'story': return this.story(c, r!, msg.choice)
        case 'rename': return this.rename(c, r!, msg.name)
      }
    } catch (e) {
      c.send({ t: 'error', msg: (e as Error).message })
    }
  }

  // ------------------------------------------------------------ sessão
  private hello(c: Conn, msg: { token?: string; room?: string }) {
    let p = msg.token ? this.store.playerByToken(msg.token) : null
    if (!p) p = this.store.createPlayer(msg.token && /^[a-zA-Z0-9-]{16,64}$/.test(msg.token) ? msg.token : uid())
    c.pid = p.id
    let ch = this.store.loadCharacter(p.id)
    if (!ch) { ch = demoCharacter(); this.store.saveCharacter(p.id, ch) }
    c.send({ t: 'welcome', token: p.token, pid: p.id, character: ch, campaign: this.store.loadCampaign(p.id), coop: this.opts.coop })
    let room: RoomState | null = null
    if (msg.room && this.opts.coop) {
      const code = String(msg.room).toUpperCase().trim()
      const byCode = this.roomByCode(code)
      if (!byCode || byCode.closed) c.send({ t: 'error', msg: `Sala ${code} não encontrada` })
      else room = this.joinCoop(c.pid, byCode)
    }
    if (!room && p.roomId) {
      const prev = this.room(p.roomId)
      if (prev && !prev.closed && (prev.hostId === p.id || prev.guestId === p.id)) room = prev
    }
    if (!room) room = this.soloRoom(p.id)
    this.attach(c, room)
  }

  private attach(c: Conn, r: RoomState) {
    c.roomId = r.id
    this.store.setRoom(c.pid!, r.id)
    r.online[c.pid!] = true
    const ch = this.store.loadCharacter(c.pid!)
    if (ch) r.names[c.pid!] = ch.name
    this.save(r)
    this.broadcast(r, [])
    this.pump(r)
  }

  private connsIn(roomId: string) { return [...this.conns].filter((c) => c.roomId === roomId) }

  private room(id: string): RoomState | null {
    let r = this.rooms.get(id) ?? null
    if (!r) {
      r = this.store.loadRoom(id)
      if (r) { r.online = {}; this.rooms.set(id, r) }
    }
    return r
  }
  private roomByCode(code: string): RoomState | null {
    for (const r of this.rooms.values()) if (r.code === code) return r
    const r = this.store.roomByCode(code)
    if (r) { r.online = {}; this.rooms.set(r.id, r) }
    return r
  }

  private soloRoom(pid: string): RoomState {
    const id = 'solo-' + pid
    const existing = this.room(id)
    if (existing) return existing
    const r = this.blankRoom(id, 'solo', pid)
    this.rooms.set(id, r)
    this.newEncounter(r)
    return r
  }

  private blankRoom(id: string, kind: 'solo' | 'coop', hostId: string): RoomState {
    const ch = this.char(hostId)
    return {
      id, code: null, kind, hostId, guestId: null, closed: false, names: { [hostId]: ch.name }, online: {},
      battle: createBattle(id + '#0', 'lobby', [heroUnit(hostId, ch, 3, 7), liaUnit()], []),
      seq: 0, result: null, patrol: { on: false, takeover: 'none', stopAfter: false, summary: null, reason: '' }, patrolDone: null,
      chat: [], marks: [], msgSeq: 0, campaign: this.store.loadCampaign(hostId), pendingGuest: false,
    }
  }

  private char(pid: string): Character {
    let ch = this.store.loadCharacter(pid)
    if (!ch) { ch = demoCharacter(); this.store.saveCharacter(pid, ch) }
    return ch
  }

  // ------------------------------------------------------------ encontros
  private newEncounter(r: RoomState): Ev[] {
    const host = this.char(r.hostId)
    const first = !host.regions.includes('cripta_patrulha')
    const kind = first ? 'intro' : 'patrulha'
    const allies: Unit[] = [heroUnit(r.hostId, host, 3, 7)]
    if (r.kind === 'coop' && r.guestId) allies.push(heroUnit(r.guestId, this.char(r.guestId), HOLD_CELL.x, HOLD_CELL.y))
    else allies.push(liaUnit())
    r.campaign = this.store.loadCampaign(r.hostId)
    const sino = r.campaign.choices.sino
    const count = kind === 'intro' ? 2 : sino === 'tocar' ? 3 : 2 + (this.rand() < 0.35 ? 1 : 0)
    r.seq++
    r.battle = createBattle(`${r.id}#${r.seq}`, kind, allies, enemiesFor(kind, this.rand, count))
    r.result = null
    r.pendingGuest = false
    if (r.patrol.on && r.patrol.summary) r.patrol.summary.incursions++
    const evs: Ev[] = [{ k: 'start', encounter: kind }]
    const lia = r.battle.units.find((u) => u.id === 'lia')
    if (lia) evs.push(this.say(r, 'Lia', kind === 'intro' ? 'segura a ponte!' : this.pickLine(['eles voltaram. Fico na ponte!', 'mais ossos… segura a ponte!', 'eu seguro a ponte, você cuida dos raios.'])))
    else evs.push(this.say(r, 'Sala', `Incursão ${r.seq}: ${r.battle.units.filter((u) => u.kind === 'hero').map((u) => u.name).join(' e ')} na Cripta.`, 'system'))
    evs.push({ k: 'turn', u: r.battle.order[0], round: 1 })
    return evs
  }

  private pickLine(lines: string[]) { return lines[Math.floor(this.rand() * lines.length)] }

  private say(r: RoomState, who: string, text: string, kind: ChatMsg['kind'] = 'companion', pid?: string): Ev {
    r.chat.push({ id: ++r.msgSeq, who, text, kind, at: Date.now(), pid })
    if (r.chat.length > 60) r.chat.splice(0, r.chat.length - 60)
    return { k: 'say', who, text, kind: kind === 'player' ? 'system' : kind }
  }

  // ------------------------------------------------------------ ações do jogador
  private act(c: Conn, r: RoomState, a: Intent) {
    const b = r.battle
    if (b.status !== 'active') throw new Error('Nenhuma batalha em andamento')
    const u = current(b)
    if (!u || u.owner !== c.pid) throw new Error('Não é o seu turno')
    if (this.autoControlled(r, u)) throw new Error('A patrulha está no controle. Use “Assumir no próximo turno”.')
    const evs = this.apply(r, u, a)
    this.after(r, evs)
  }

  private apply(r: RoomState, u: Unit, a: Intent): Ev[] {
    const b = r.battle
    if (a.type === 'move') {
      if (!inBounds(a.x, a.y)) throw new Error('Casa inválida')
      return applyMove(b, u, a.x, a.y)
    }
    if (a.type === 'cast') {
      if (!SPELLS[a.spell]) throw new Error('Habilidade desconhecida')
      const evs = applyCast(b, u, a.spell, a.x, a.y)
      return [...evs, ...this.reactions(r, evs), ...advance(b)]
    }
    return advance(b)
  }

  // falas contextuais da Lia
  private reactions(r: RoomState, evs: Ev[]): Ev[] {
    const lia = r.battle.units.find((u) => u.id === 'lia')
    if (!lia || !alive(lia)) return []
    for (const e of evs) {
      if (e.k !== 'cast') continue
      if (e.spell === 'tempestade' && e.hits.length >= 2) return [this.say(r, 'Lia', this.pickLine(['belo raio!', 'isso! Pegou os dois!', 'que estrondo!']))]
      if (e.spell === 'lanca_gelo' && e.hits.some((h) => h.frozen)) return [this.say(r, 'Lia', 'congelou! Esse não sai do lugar.')]
      if (e.spell === 'barreira' && e.hits.some((h) => h.u === 'lia')) return [this.say(r, 'Lia', 'valeu pelo escudo!')]
      if (e.hits.some((h) => h.u === 'lia') && lia.hp < 25 && lia.hp > 0) return [this.say(r, 'Lia', 'preciso de cobertura aqui!')]
    }
    return []
  }

  private after(r: RoomState, evs: Ev[]) {
    const end = evs.find((e): e is Extract<Ev, { k: 'end' }> => e.k === 'end') ?? checkEnd(r.battle)
    if (end) {
      if (!evs.includes(end)) evs.push(end)
      evs.push(...this.finish(r))
    }
    this.save(r)
    this.broadcast(r, evs)
    this.lastAnim.set(r.id, animMs(evs))
    this.pump(r)
  }
  private lastAnim = new Map<string, number>()

  // ------------------------------------------------------------ fim de batalha e recompensas (uma única vez)
  private finish(r: RoomState): Ev[] {
    const b = r.battle
    const evs: Ev[] = []
    const rewards: Record<string, Reward> = {}
    let story = false
    if (b.status === 'victory') {
      const dead = b.units.filter((u) => u.team === 'enemy')
      const bonus = r.campaign.choices.sino === 'tocar' ? 1.25 : 1
      const xp = Math.round(dead.length * ENEMIES.esqueleto.xp * bonus)
      const gold = dead.length * ENEMIES.esqueleto.gold
      for (const hero of b.units.filter((u) => u.kind === 'hero' && u.owner)) {
        const pid = hero.owner!
        const items: Record<string, number> = {}
        for (let i = 0; i < dead.length; i++) {
          const roll = this.rand()
          if (roll < 0.06) items.cranio_runico = (items.cranio_runico ?? 0) + 1
          else if (roll < 0.4) items.costela_antiga = (items.costela_antiga ?? 0) + 1
        }
        const pre = this.char(pid)
        if (this.rand() < 0.08 && !pre.inventory.manto_ossos && pre.equipment.armadura !== 'manto_ossos') items.manto_ossos = 1
        const rw: Reward = { name: pre.name, xp, gold, items, learned: [], regions: [], levelUps: 0, level: pre.level, first: false }
        const ok = this.store.grantOnce(pid, 'enc:' + b.id, (ch) => {
          rw.levelUps = addXp(ch, xp)
          ch.gold += gold
          for (const [id, q] of Object.entries(items)) ch.inventory[id] = (ch.inventory[id] ?? 0) + q
          rw.level = ch.level
        })
        if (!ok) rw.already = true
        const first = this.store.grantOnce(pid, 'first_win:cripta', (ch) => {
          ch.inventory.cajado_sino = (ch.inventory.cajado_sino ?? 0) + 1
          if (!ch.learned.includes('lanca_gelo')) ch.learned.push('lanca_gelo')
          if (!ch.regions.includes('cripta_patrulha')) ch.regions.push('cripta_patrulha')
        })
        if (first) {
          rw.first = true
          rw.items.cajado_sino = 1
          rw.learned.push('lanca_gelo')
          rw.regions.push('cripta_patrulha')
          if (pid === r.hostId && !r.campaign.choices.sino) story = true
        }
        rewards[pid] = rw
        this.pushChar(pid)
        if (r.patrol.on && pid === r.hostId && r.patrol.summary && ok) {
          const s = r.patrol.summary
          s.wins++; s.xp += xp; s.gold += gold; s.levelUps += rw.levelUps
          for (const [id, q] of Object.entries(items)) s.items[id] = (s.items[id] ?? 0) + q
        }
      }
      const lia = b.units.find((u) => u.id === 'lia')
      if (lia) evs.push(this.say(r, 'Lia', this.pickLine(['a cripta é nossa.', 'ufa. Bom trabalho!', 'o sino ficou quieto… por enquanto.'])))
    } else {
      evs.push(this.say(r, 'Sala', 'Derrota. Os mortos tomaram a ponte.', 'system'))
      if (r.patrol.on) r.patrol.stopAfter = true
      if (r.patrol.summary) r.patrol.summary.reason = 'O mago caiu em combate'
    }
    r.result = { status: b.status as 'victory' | 'defeat', rewards, story }
    if (r.kind === 'coop' && r.pendingGuest) r.pendingGuest = false
    return evs
  }

  private pushChar(pid: string) {
    const ch = this.store.loadCharacter(pid)
    for (const c of this.conns) if (c.pid === pid) c.send({ t: 'char', character: ch })
  }

  // ------------------------------------------------------------ próxima incursão / patrulha
  private next(c: Conn, r: RoomState) {
    if (r.hostId !== c.pid) throw new Error('Só o anfitrião inicia a próxima incursão')
    if (r.battle.status === 'active') throw new Error('A batalha ainda está em andamento')
    if (r.result?.story) throw new Error('Escolha o destino do sino antes de seguir')
    r.patrolDone = null
    this.after(r, this.newEncounter(r))
  }

  private patrolCmd(c: Conn, r: RoomState, cmd: string) {
    if (r.kind !== 'solo') throw new Error('A patrulha é do modo solo')
    if (r.hostId !== c.pid) throw new Error('Sala de outro jogador')
    const p = r.patrol
    if (cmd === 'dismiss') { r.patrolDone = null; return this.after(r, []) }
    if (cmd === 'start') {
      if (!this.char(c.pid).regions.includes('cripta_patrulha')) throw new Error('Vença a Cripta uma vez para liberar a patrulha')
      if (r.result?.story) throw new Error('Escolha o destino do sino antes de patrulhar')
      p.on = true
      p.takeover = 'none'
      p.stopAfter = false
      p.summary = { incursions: r.battle.status === 'active' ? 1 : 0, wins: 0, xp: 0, gold: 0, items: {}, levelUps: 0 }
      r.patrolDone = null
      const evs: Ev[] = [this.say(r, 'Patrulha', 'Patrulha iniciada. O mago decide sozinho; você pode assumir quando quiser.', 'patrol')]
      if (r.battle.status !== 'active') evs.push(...this.newEncounter(r))
      return this.after(r, evs)
    }
    if (!p.on) throw new Error('A patrulha não está ativa')
    if (cmd === 'takeover') {
      const cur = current(r.battle)
      p.takeover = r.battle.status === 'active' && cur?.owner === c.pid && !this.timers.has(r.id) ? 'manual' : 'pending'
      if (p.takeover === 'manual') this.clearTimer(r.id)
      return this.after(r, [this.say(r, 'Patrulha', p.takeover === 'manual' ? 'Você assumiu este turno.' : 'Você assume no próximo turno do mago.', 'patrol')])
    }
    if (cmd === 'resume') {
      p.takeover = 'none'
      return this.after(r, [this.say(r, 'Patrulha', 'Controle devolvido à patrulha.', 'patrol')])
    }
    if (cmd === 'stopAfter') { p.stopAfter = true; return this.after(r, [this.say(r, 'Patrulha', 'A patrulha termina ao fim desta incursão.', 'patrol')]) }
    if (cmd === 'cancelStop') { p.stopAfter = false; return this.after(r, []) }
  }

  private endPatrol(r: RoomState) {
    const s = r.patrol.summary
    r.patrol = { on: false, takeover: 'none', stopAfter: false, summary: null, reason: '' }
    r.patrolDone = s ?? { incursions: 0, wins: 0, xp: 0, gold: 0, items: {}, levelUps: 0 }
    this.after(r, [this.say(r, 'Patrulha', `Patrulha encerrada: ${r.patrolDone.wins} vitórias, +${r.patrolDone.xp} XP.`, 'patrol')])
  }

  private autoControlled(r: RoomState, u: Unit) {
    if (!u.owner) return true
    if (r.kind === 'solo' && r.patrol.on && r.patrol.takeover !== 'manual' && u.owner === r.hostId) return true
    return false
  }

  // agenda a próxima jogada automática (IA, patrulha, ou próxima incursão da patrulha)
  pump(r: RoomState) {
    if (!this.connsIn(r.id).length || this.timers.has(r.id)) return
    const wait = (this.lastAnim.get(r.id) ?? 0) + 320
    const delay = (ms: number) => (this.opts.delay ? this.opts.delay(ms) : ms)
    const b = r.battle
    if (b.status !== 'active') {
      if (r.patrol.on && r.result) {
        if (r.patrol.stopAfter || r.result.status === 'defeat') return this.schedule(r, delay(wait + 900), () => this.endPatrol(r))
        this.schedule(r, delay(wait + 2200), () => { if (r.patrol.on && r.battle.status !== 'active') this.after(r, this.newEncounter(r)) })
      }
      return
    }
    const u = current(b)
    if (!u) return
    if (r.patrol.on && r.patrol.takeover === 'pending' && u.owner === r.hostId) {
      r.patrol.takeover = 'manual'
      this.say(r, 'Patrulha', 'Seu turno: você está no controle.', 'patrol')
      this.save(r)
      this.broadcast(r, [])
      return
    }
    let auto = this.autoControlled(r, u)
    let extra = 0
    if (!auto && u.owner && !r.online[u.owner]) { auto = true; extra = 5000 }
    if (!auto) return
    const uid = u.id
    this.schedule(r, delay(wait + extra), () => {
      // o jogador ausente pode ter voltado durante a espera: devolve o turno a ele
      const cur = current(r.battle)
      if (!cur || cur.id !== uid) return
      if (!this.autoControlled(r, cur) && cur.owner && r.online[cur.owner]) return
      this.runAI(r)
    })
  }

  private schedule(r: RoomState, ms: number, fn: () => void) {
    this.timers.set(r.id, setTimeout(() => { this.timers.delete(r.id); fn() }, ms))
  }
  private clearTimer(id: string) {
    const t = this.timers.get(id)
    if (t) clearTimeout(t)
    this.timers.delete(id)
  }

  private runAI(r: RoomState) {
    const b = r.battle
    if (b.status !== 'active') return
    const u = current(b)
    if (!u) return
    const plan = planFor(b, u)
    const evs: Ev[] = []
    const away = u.kind === 'hero' && !this.autoControlled(r, u)
    if (away) evs.push(this.say(r, 'Sala', `${u.name} está ausente: ${plan.reason.toLowerCase()}`))
    else if (u.kind === 'hero') evs.push(this.say(r, 'Patrulha', plan.reason, 'patrol'))
    r.patrol.reason = u.kind === 'hero' ? plan.reason : r.patrol.reason
    for (const step of plan.steps) {
      try {
        evs.push(...this.apply(r, u, step))
      } catch (e) {
        this.opts.log?.('IA: jogada inválida', u.id, step, (e as Error).message)
        evs.push(...advance(b))
      }
      if (step.type !== 'move' || b.status !== 'active') break
    }
    // reação da Lia quando um esqueleto pisa na ponte
    const mv = evs.find((e) => e.k === 'move' && e.u.startsWith('e'))
    if (mv && mv.k === 'move' && mv.path.some(([x, y]) => x === 4 && y === 4) && b.units.some((x) => x.id === 'lia' && alive(x))) evs.push(this.say(r, 'Lia', 'estão na ponte!'))
    this.after(r, evs)
  }

  // ------------------------------------------------------------ ficha, equipamentos, grimório
  private equip(c: Conn, itemId: string) {
    const it = ITEMS[itemId]
    if (!it || !it.slot) throw new Error('Item não equipável')
    const ch = this.char(c.pid!)
    if (!(ch.inventory[itemId] > 0)) throw new Error('Você não tem esse item')
    const slot = it.slot as Slot
    const prev = ch.equipment[slot]
    ch.inventory[itemId]--
    if (!ch.inventory[itemId]) delete ch.inventory[itemId]
    if (prev) ch.inventory[prev] = (ch.inventory[prev] ?? 0) + 1
    ch.equipment[slot] = itemId
    this.store.saveCharacter(c.pid!, ch)
    this.pushChar(c.pid!)
    this.refreshIdleHero(c.pid!)
  }

  private prepare(c: Conn, spells: SpellId[]) {
    const ch = this.char(c.pid!)
    const uniq = [...new Set(spells)].filter((s) => MAGE_SPELLS.includes(s))
    if (!uniq.length || uniq.length > PREPARED_SLOTS) throw new Error(`Prepare de 1 a ${PREPARED_SLOTS} magias`)
    if (uniq.some((s) => !ch.learned.includes(s))) throw new Error('Magia ainda não aprendida')
    ch.prepared = uniq
    this.store.saveCharacter(c.pid!, ch)
    this.pushChar(c.pid!)
    this.refreshIdleHero(c.pid!)
  }

  // fora de combate (resultado/lobby), a ficha nova já aparece no herói do tabuleiro
  private refreshIdleHero(pid: string) {
    for (const r of this.rooms.values()) {
      if (r.battle.status === 'active') continue
      const u = r.battle.units.find((x) => x.owner === pid)
      if (!u) continue
      const ch = this.char(pid)
      const s = effectiveStats(ch)
      Object.assign(u, { atk: s.atk, def: s.def, spells: [...ch.prepared], hpMax: s.hpMax, mpMax: s.mpMax, name: ch.name, level: ch.level })
      this.save(r)
      this.broadcast(r, [])
    }
  }

  private rename(c: Conn, r: RoomState, name: string) {
    const n = String(name ?? '').trim().slice(0, 16)
    if (n.length < 2) throw new Error('Nome muito curto')
    const ch = this.char(c.pid!)
    ch.name = n
    this.store.saveCharacter(c.pid!, ch)
    r.names[c.pid!] = n
    this.pushChar(c.pid!)
    this.refreshIdleHero(c.pid!)
    this.broadcast(r, [])
  }

  // ------------------------------------------------------------ chat, marcações, história
  private chat(c: Conn, r: RoomState, text: string) {
    const t = String(text ?? '').replace(/\s+/g, ' ').trim().slice(0, 200)
    if (!t) return
    if (r.kind !== 'coop') throw new Error('O chat de grupo funciona na sala cooperativa')
    const ev = this.say(r, r.names[c.pid!] ?? 'Jogador', t, 'player', c.pid)
    this.save(r)
    this.broadcast(r, [ev])
  }

  private mark(c: Conn, r: RoomState, x: number, y: number) {
    if (!inBounds(x, y)) throw new Error('Casa inválida')
    const name = r.names[c.pid!] ?? 'Jogador'
    r.marks.push({ id: ++r.msgSeq, x, y, by: c.pid!, name, at: Date.now() })
    if (r.marks.length > 6) r.marks.shift()
    this.save(r)
    this.broadcast(r, [{ k: 'mark', x, y, name }])
  }

  private story(c: Conn, r: RoomState, choice: 'tocar' | 'silenciar') {
    if (c.pid !== r.hostId) throw new Error('A história pertence à campanha do anfitrião')
    if (choice !== 'tocar' && choice !== 'silenciar') throw new Error('Escolha inválida')
    const camp = this.store.loadCampaign(r.hostId)
    if (camp.choices.sino) throw new Error('O destino do sino já foi decidido')
    camp.choices.sino = choice
    this.store.saveCampaign(r.hostId, camp)
    r.campaign = camp
    if (r.result) r.result.story = false
    const text = choice === 'tocar' ? 'O sino tocou. Mais mortos virão à ponte, e com mais recompensa.' : 'O sino foi silenciado. A cripta fica mais calma.'
    this.after(r, [this.say(r, 'Campanha', text, 'system')])
  }

  // ------------------------------------------------------------ cooperativo
  private coop(c: Conn, r: RoomState, cmd: string, code?: string) {
    if (!this.opts.coop) throw new Error('Cooperativo precisa do servidor (npm run dev)')
    const pid = c.pid!
    if (cmd === 'create') {
      if (r.kind === 'coop') throw new Error('Você já está numa sala')
      let newCode = ''
      do newCode = Array.from({ length: 6 }, () => CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)]).join('')
      while (this.roomByCode(newCode))
      const room = this.blankRoom('coop-' + uid(), 'coop', pid)
      room.code = newCode
      this.rooms.set(room.id, room)
      this.say(room, 'Sala', `Sala ${newCode} criada. Envie o convite; quem entrar ocupa a vaga da Lia.`, 'system')
      this.save(room)
      this.leaveConn(c, r)
      return this.attach(c, room)
    }
    if (cmd === 'join') {
      const room = this.roomByCode(String(code ?? '').toUpperCase().trim())
      if (!room || room.closed) throw new Error('Sala não encontrada')
      const joined = this.joinCoop(pid, room)
      this.leaveConn(c, r)
      return this.attach(c, joined)
    }
    if (cmd === 'start') {
      if (r.kind !== 'coop' || r.hostId !== pid) throw new Error('Só o anfitrião começa')
      if (r.battle.status === 'active') throw new Error('Já há uma batalha')
      if (r.result?.story) throw new Error('Escolha o destino do sino antes')
      return this.after(r, this.newEncounter(r))
    }
    if (cmd === 'leave') {
      if (r.kind !== 'coop') throw new Error('Você não está numa sala cooperativa')
      const others = this.connsIn(r.id).filter((o) => o.pid !== pid)
      if (r.hostId === pid) {
        r.closed = true
        this.say(r, 'Sala', 'O anfitrião encerrou a sala.', 'system')
        this.clearTimer(r.id)
        this.save(r)
        for (const o of others) { o.send({ t: 'notice', msg: 'O anfitrião encerrou a sala. Voltando à sua Cripta.' }); this.attach(o, this.soloRoom(o.pid!)) }
      } else {
        r.guestId = null
        delete r.online[pid]
        this.say(r, 'Sala', `${r.names[pid] ?? 'Parceiro'} saiu. A Lia volta no próximo encontro.`, 'system')
        this.save(r)
        this.broadcast(r, [])
      }
      for (const o of this.connsIn(r.id).filter((o) => o.pid === pid)) this.attach(o, this.soloRoom(pid))
      return
    }
  }

  private leaveConn(c: Conn, r: RoomState | null) {
    if (!r) return
    c.roomId = undefined
    r.online[c.pid!] = this.connsIn(r.id).some((o) => o.pid === c.pid)
    if (!this.connsIn(r.id).length) this.clearTimer(r.id)
  }

  private joinCoop(pid: string, room: RoomState): RoomState {
    if (room.hostId === pid) return room
    if (room.guestId && room.guestId !== pid) throw new Error('A sala já tem dois jogadores')
    if (room.guestId === pid) return room
    room.guestId = pid
    const ch = this.char(pid)
    room.names[pid] = ch.name
    if (room.battle.status === 'lobby' || (room.battle.status !== 'active' && !room.result)) {
      room.battle = createBattle(room.id + '#0', 'lobby', [heroUnit(room.hostId, this.char(room.hostId), 3, 7), heroUnit(pid, ch, HOLD_CELL.x, HOLD_CELL.y)], [])
      this.say(room, 'Sala', `${ch.name} entrou com a própria ficha e ocupa a vaga da Lia.`, 'system')
    } else {
      room.pendingGuest = true
      this.say(room, 'Sala', `${ch.name} entrou. Ocupa a vaga da Lia a partir do próximo encontro.`, 'system')
    }
    this.save(room)
    return room
  }

  // ------------------------------------------------------------ envio
  private save(r: RoomState) { this.store.saveRoom(r) }

  broadcast(r: RoomState, events: Ev[]) {
    for (const c of this.connsIn(r.id)) c.send({ t: 'room', room: r, events, you: c.pid })
  }

  // usado pelos testes
  debugRoomOf(pid: string) { for (const r of this.rooms.values()) if (r.hostId === pid || r.guestId === pid) if (!r.closed) return r; return null }
}

export function reachPath(b: Battle, u: Unit, x: number, y: number) {
  return pathTo(reachable(b, u), x, y)
}
export { key }
