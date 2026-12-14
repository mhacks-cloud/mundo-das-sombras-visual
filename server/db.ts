// Persistência em SQLite (node:sqlite). Personagem normalizado em tabelas próprias;
// recompensas registradas com chave única para nunca serem concedidas duas vezes.
import { DatabaseSync } from 'node:sqlite'
import { randomUUID } from 'node:crypto'
import { mkdirSync } from 'node:fs'
import { dirname } from 'node:path'
import type { Store, Player, Campaign, RoomState } from '../shared/hub.ts'
import type { Character, SpellId, Slot } from '../shared/data.ts'

export function openStore(file: string): Store & { db: DatabaseSync } {
  if (file !== ':memory:') mkdirSync(dirname(file), { recursive: true })
  const db = new DatabaseSync(file)
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;
    CREATE TABLE IF NOT EXISTS players (
      id TEXT PRIMARY KEY, token TEXT NOT NULL UNIQUE, room_id TEXT, created_at INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS characters (
      player_id TEXT PRIMARY KEY REFERENCES players(id), name TEXT NOT NULL, classe TEXT NOT NULL,
      level INTEGER NOT NULL, xp INTEGER NOT NULL, gold INTEGER NOT NULL, hp_max INTEGER NOT NULL, mp_max INTEGER NOT NULL,
      atk INTEGER NOT NULL, def INTEGER NOT NULL, mov INTEGER NOT NULL, updated_at INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS equipment (
      player_id TEXT NOT NULL REFERENCES players(id), slot TEXT NOT NULL, item_id TEXT NOT NULL, PRIMARY KEY (player_id, slot));
    CREATE TABLE IF NOT EXISTS inventory (
      player_id TEXT NOT NULL REFERENCES players(id), item_id TEXT NOT NULL, qty INTEGER NOT NULL CHECK (qty > 0), PRIMARY KEY (player_id, item_id));
    CREATE TABLE IF NOT EXISTS spells (
      player_id TEXT NOT NULL REFERENCES players(id), spell_id TEXT NOT NULL, prepared_slot INTEGER, learned_order INTEGER NOT NULL,
      PRIMARY KEY (player_id, spell_id));
    CREATE TABLE IF NOT EXISTS regions (
      player_id TEXT NOT NULL REFERENCES players(id), region_id TEXT NOT NULL, unlocked_at INTEGER NOT NULL, PRIMARY KEY (player_id, region_id));
    CREATE TABLE IF NOT EXISTS reward_claims (
      player_id TEXT NOT NULL REFERENCES players(id), reward_key TEXT NOT NULL, claimed_at INTEGER NOT NULL, PRIMARY KEY (player_id, reward_key));
    CREATE TABLE IF NOT EXISTS campaigns (
      player_id TEXT NOT NULL REFERENCES players(id), choice_key TEXT NOT NULL, choice TEXT NOT NULL, PRIMARY KEY (player_id, choice_key));
    CREATE TABLE IF NOT EXISTS rooms (
      id TEXT PRIMARY KEY, code TEXT UNIQUE, kind TEXT NOT NULL, host_id TEXT NOT NULL, state TEXT NOT NULL, updated_at INTEGER NOT NULL);
  `)

  const q = {
    byToken: db.prepare('SELECT id, token, room_id FROM players WHERE token = ?'),
    insPlayer: db.prepare('INSERT INTO players (id, token, room_id, created_at) VALUES (?, ?, NULL, ?)'),
    setRoom: db.prepare('UPDATE players SET room_id = ? WHERE id = ?'),
    getChar: db.prepare('SELECT * FROM characters WHERE player_id = ?'),
    upChar: db.prepare(`INSERT INTO characters (player_id, name, classe, level, xp, gold, hp_max, mp_max, atk, def, mov, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(player_id) DO UPDATE SET name=excluded.name, classe=excluded.classe, level=excluded.level, xp=excluded.xp, gold=excluded.gold,
      hp_max=excluded.hp_max, mp_max=excluded.mp_max, atk=excluded.atk, def=excluded.def, mov=excluded.mov, updated_at=excluded.updated_at`),
    getEquip: db.prepare('SELECT slot, item_id FROM equipment WHERE player_id = ?'),
    delEquip: db.prepare('DELETE FROM equipment WHERE player_id = ?'),
    insEquip: db.prepare('INSERT INTO equipment (player_id, slot, item_id) VALUES (?, ?, ?)'),
    getInv: db.prepare('SELECT item_id, qty FROM inventory WHERE player_id = ? ORDER BY item_id'),
    delInv: db.prepare('DELETE FROM inventory WHERE player_id = ?'),
    insInv: db.prepare('INSERT INTO inventory (player_id, item_id, qty) VALUES (?, ?, ?)'),
    getSpells: db.prepare('SELECT spell_id, prepared_slot FROM spells WHERE player_id = ? ORDER BY learned_order'),
    delSpells: db.prepare('DELETE FROM spells WHERE player_id = ?'),
    insSpell: db.prepare('INSERT INTO spells (player_id, spell_id, prepared_slot, learned_order) VALUES (?, ?, ?, ?)'),
    getRegions: db.prepare('SELECT region_id FROM regions WHERE player_id = ? ORDER BY unlocked_at, region_id'),
    insRegion: db.prepare('INSERT OR IGNORE INTO regions (player_id, region_id, unlocked_at) VALUES (?, ?, ?)'),
    claim: db.prepare('INSERT OR IGNORE INTO reward_claims (player_id, reward_key, claimed_at) VALUES (?, ?, ?)'),
    getCamp: db.prepare('SELECT choice_key, choice FROM campaigns WHERE player_id = ?'),
    upCamp: db.prepare('INSERT INTO campaigns (player_id, choice_key, choice) VALUES (?, ?, ?) ON CONFLICT(player_id, choice_key) DO UPDATE SET choice = excluded.choice'),
    getRoom: db.prepare('SELECT state FROM rooms WHERE id = ?'),
    roomByCode: db.prepare('SELECT state FROM rooms WHERE code = ?'),
    upRoom: db.prepare(`INSERT INTO rooms (id, code, kind, host_id, state, updated_at) VALUES (?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET code=excluded.code, state=excluded.state, updated_at=excluded.updated_at`),
  }

  const tx = <T>(fn: () => T): T => {
    db.exec('BEGIN IMMEDIATE')
    try {
      const r = fn()
      db.exec('COMMIT')
      return r
    } catch (e) {
      db.exec('ROLLBACK')
      throw e
    }
  }

  function loadCharacter(pid: string): Character | null {
    const row = q.getChar.get(pid) as Record<string, number | string> | undefined
    if (!row) return null
    const equipment: Record<Slot, string | null> = { arma: null, armadura: null }
    for (const e of q.getEquip.all(pid) as { slot: Slot; item_id: string }[]) equipment[e.slot] = e.item_id
    const inventory: Record<string, number> = {}
    for (const i of q.getInv.all(pid) as { item_id: string; qty: number }[]) inventory[i.item_id] = i.qty
    const sp = q.getSpells.all(pid) as { spell_id: SpellId; prepared_slot: number | null }[]
    return {
      name: String(row.name), classe: 'mago', level: Number(row.level), xp: Number(row.xp), gold: Number(row.gold),
      hpMax: Number(row.hp_max), mpMax: Number(row.mp_max), atk: Number(row.atk), def: Number(row.def), mov: Number(row.mov),
      equipment, inventory,
      learned: sp.map((s) => s.spell_id),
      prepared: sp.filter((s) => s.prepared_slot !== null).sort((a, b) => a.prepared_slot! - b.prepared_slot!).map((s) => s.spell_id),
      regions: (q.getRegions.all(pid) as { region_id: string }[]).map((r) => r.region_id),
    }
  }

  function writeCharacter(pid: string, c: Character) {
    const now = Date.now()
    q.upChar.run(pid, c.name, c.classe, c.level, c.xp, c.gold, c.hpMax, c.mpMax, c.atk, c.def, c.mov, now)
    q.delEquip.run(pid)
    for (const [slot, item] of Object.entries(c.equipment)) if (item) q.insEquip.run(pid, slot, item)
    q.delInv.run(pid)
    for (const [item, qty] of Object.entries(c.inventory)) if (qty > 0) q.insInv.run(pid, item, qty)
    q.delSpells.run(pid)
    c.learned.forEach((s, i) => { const slot = c.prepared.indexOf(s); q.insSpell.run(pid, s, slot >= 0 ? slot : null, i) })
    for (const r of c.regions) q.insRegion.run(pid, r, now)
  }

  return {
    db,
    playerByToken(token) {
      const r = q.byToken.get(token) as { id: string; token: string; room_id: string | null } | undefined
      return r ? { id: r.id, token: r.token, roomId: r.room_id } : null
    },
    createPlayer(token) {
      const p: Player = { id: randomUUID(), token, roomId: null }
      q.insPlayer.run(p.id, token, Date.now())
      return p
    },
    setRoom(pid, roomId) { q.setRoom.run(roomId, pid) },
    loadCharacter,
    saveCharacter(pid, c) { tx(() => writeCharacter(pid, c)) },
    loadCampaign(pid): Campaign {
      const choices: Record<string, string> = {}
      for (const r of q.getCamp.all(pid) as { choice_key: string; choice: string }[]) choices[r.choice_key] = r.choice
      return { choices }
    },
    saveCampaign(pid, c) { tx(() => { for (const [k, v] of Object.entries(c.choices)) q.upCamp.run(pid, k, v) }) },
    grantOnce(pid, key, mutate) {
      return tx(() => {
        const res = q.claim.run(pid, key, Date.now())
        if (Number(res.changes) === 0) return false
        const c = loadCharacter(pid)
        if (!c) throw new Error('personagem inexistente')
        mutate(c)
        writeCharacter(pid, c)
        return true
      })
    },
    loadRoom(id) {
      const r = q.getRoom.get(id) as { state: string } | undefined
      return r ? (JSON.parse(r.state) as RoomState) : null
    },
    roomByCode(code) {
      const r = q.roomByCode.get(code) as { state: string } | undefined
      return r ? (JSON.parse(r.state) as RoomState) : null
    },
    saveRoom(r) { q.upRoom.run(r.id, r.code, r.kind, r.hostId, JSON.stringify(r), Date.now()) },
  }
}
