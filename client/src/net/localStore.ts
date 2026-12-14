// Armazenamento da prévia offline (localStorage, ou memória se o navegador bloquear).
import type { Store, Player, Campaign, RoomState } from '../../../shared/hub.ts'
import type { Character } from '../../../shared/data.ts'

interface Data {
  players: Record<string, Player>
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
    this.d = d ?? { players: {}, chars: {}, camps: {}, claims: {}, rooms: {} }
  }
  private flush() {
    if (this.mem) return
    try { localStorage.setItem(KEY, JSON.stringify(this.d)) } catch { this.mem = true }
  }
  private clone<T>(v: T): T { return v == null ? v : JSON.parse(JSON.stringify(v)) }
  playerByToken(token: string) { return this.clone(Object.values(this.d.players).find((p) => p.token === token) ?? null) }
  createPlayer(token: string) {
    const p: Player = { id: 'p-' + Math.random().toString(36).slice(2, 10), token, roomId: null }
    this.d.players[p.id] = p
    this.flush()
    return this.clone(p)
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
