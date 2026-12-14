// Armazenamento da prévia offline (localStorage, ou memória se o navegador bloquear).
import type { Store, Player, Account, Campaign, RoomState } from '../../../shared/hub.ts'
import { normalizeCharacter, type Character } from '../../../shared/data.ts'

interface Data {
  accounts: Record<string, Account>
  players: Record<string, Player & { token?: string; at?: number }>
  chars: Record<string, Character>
  camps: Record<string, Campaign>
  claims: Record<string, Record<string, number>>
  rooms: Record<string, RoomState>
}
const KEY = 'mds:offline:v1'

export class LocalStore implements Store {
  d: Data
  mem = false
  constructor() {
    let d: Data | null = null
    try { d = JSON.parse(localStorage.getItem(KEY) ?? 'null') } catch { this.mem = true }
    this.d = d ?? { accounts: {}, players: {}, chars: {}, camps: {}, claims: {}, rooms: {} }
    // saves antigos (um personagem por token): cada jogador vira uma conta com o mesmo token
    this.d.accounts ??= {}
    for (const p of Object.values(this.d.players)) {
      if (p.accountId) continue
      p.accountId = p.id
      if (p.token) this.d.accounts[p.id] = { id: p.id, token: p.token }
    }
  }
  private flush() {
    if (this.mem) return
    try { localStorage.setItem(KEY, JSON.stringify(this.d)) } catch { this.mem = true }
  }
  private clone<T>(v: T): T { return v == null ? v : JSON.parse(JSON.stringify(v)) }
  private id(prefix: string) { return prefix + Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4) }
  accountByToken(token: string) { return this.clone(Object.values(this.d.accounts).find((a) => a.token === token) ?? null) }
  createAccount(token: string) {
    const a: Account = { id: this.id('a-'), token }
    this.d.accounts[a.id] = a
    this.flush()
    return this.clone(a)
  }
  heroesOf(accountId: string) {
    return Object.values(this.d.players).filter((p) => p.accountId === accountId).sort((a, b) => (a.at ?? 0) - (b.at ?? 0))
      .map((p) => ({ id: p.id, accountId: p.accountId, roomId: p.roomId }))
  }
  player(pid: string) { const p = this.d.players[pid]; return p ? { id: p.id, accountId: p.accountId, roomId: p.roomId } : null }
  createHero(accountId: string, c: Character) {
    const p = { id: this.id('p-'), accountId, roomId: null, at: Date.now() }
    this.d.players[p.id] = p
    this.d.chars[p.id] = this.clone(c)
    this.flush()
    return { id: p.id, accountId, roomId: null }
  }
  setRoom(pid: string, roomId: string | null) { if (this.d.players[pid]) { this.d.players[pid].roomId = roomId; this.flush() } }
  loadCharacter(pid: string) { return this.clone(this.d.chars[pid] ?? null) }
  saveCharacter(pid: string, c: Character) { this.d.chars[pid] = this.clone(c); this.flush() }
  loadCampaign(pid: string) { return this.clone(this.d.camps[pid] ?? { choices: {} }) }
  saveCampaign(pid: string, c: Campaign) { this.d.camps[pid] = this.clone(c); this.flush() }
  grantOnce(pid: string, key: string, mutate: (c: Character) => void) {
    const claims = (this.d.claims[pid] ??= {})
    if (claims[key]) return false
    const c = this.loadCharacter(pid)
    if (!c) return false
    normalizeCharacter(c)
    mutate(c)
    claims[key] = Date.now()
    this.d.chars[pid] = c
    this.flush()
    return true
  }
  loadRoom(id: string) { return this.clone(this.d.rooms[id] ?? null) }
  roomByCode(code: string) { return this.clone(Object.values(this.d.rooms).find((r) => r.code === code) ?? null) }
  saveRoom(r: RoomState) { this.d.rooms[r.id] = this.clone(r); this.flush() }
}
