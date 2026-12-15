// Editor de mundo (servidor): mapas editáveis em SQLite (rascunho, publicado e histórico de versões), assets PNG
// importados e a API administrativa. Toda rota confere a conta pelo token (cabeçalho Authorization) e exige a marca
// de administrador gravada no banco: a interface nunca basta. Nada é gravado sem passar por validateDoc.
import type { IncomingMessage, ServerResponse } from 'node:http'
import type { DatabaseSync } from 'node:sqlite'
import { randomBytes } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync } from 'node:fs'
import { readFile, writeFile, unlink } from 'node:fs/promises'
import { join } from 'node:path'
import { MAPS } from '../shared/maps.ts'
import {
  builtinDoc, applyDoc, dropDoc, validateDoc, newDoc, dependenciesOf, isBuiltin, BUILTIN_IDS, THEMES, CATEGORIES,
  type MapDoc, type Theme, type ValidateCtx, type CategoryId,
} from '../shared/mapdoc.ts'
import type { Hub, Store } from '../shared/hub.ts'

export interface CustomAsset { name: string; label: string; file: string; fw: number; fh: number; frames: number; ax: number; ay: number; scale?: number; category: CategoryId }
interface MapRow { id: string; draft: string; published: string | null; draft_rev: number; published_rev: number; draft_edited: number; published_edited: number; deleted: number; updated_at: number | null; updated_by: string | null; published_at: number | null }

const MAX_JSON = 2 * 1024 * 1024
const MAX_PNG = 1024 * 1024
const AUTOSAVE_KEEP = 20

export function createWorld(db: DatabaseSync, store: Store, opts: { root: string; assetsDir: string; manifest: string[] }) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS map_docs (
      id TEXT PRIMARY KEY, draft TEXT NOT NULL, published TEXT, draft_rev INTEGER NOT NULL DEFAULT 1, published_rev INTEGER NOT NULL DEFAULT 0,
      draft_edited INTEGER NOT NULL DEFAULT 0, published_edited INTEGER NOT NULL DEFAULT 0, deleted INTEGER NOT NULL DEFAULT 0,
      updated_at INTEGER, updated_by TEXT, published_at INTEGER, published_by TEXT);
    CREATE TABLE IF NOT EXISTS map_versions (
      id INTEGER PRIMARY KEY AUTOINCREMENT, map_id TEXT NOT NULL, kind TEXT NOT NULL, rev INTEGER, doc TEXT NOT NULL, note TEXT, author TEXT, created_at INTEGER NOT NULL);
    CREATE INDEX IF NOT EXISTS map_versions_map ON map_versions(map_id, id);
    CREATE TABLE IF NOT EXISTS editor_assets (
      id TEXT PRIMARY KEY, name TEXT NOT NULL, category TEXT NOT NULL, file TEXT NOT NULL, fw INTEGER NOT NULL, fh INTEGER NOT NULL,
      frames INTEGER NOT NULL, ax INTEGER NOT NULL, ay INTEGER NOT NULL, scale REAL, created_by TEXT, created_at INTEGER NOT NULL);
  `)
  const cols = (db.prepare('PRAGMA table_info(accounts)').all() as { name: string }[]).map((c) => c.name)
  if (!cols.includes('admin')) db.exec('ALTER TABLE accounts ADD COLUMN admin INTEGER NOT NULL DEFAULT 0')
  mkdirSync(opts.assetsDir, { recursive: true })

  const tx = <T>(fn: () => T): T => {
    db.exec('BEGIN IMMEDIATE')
    try { const r = fn(); db.exec('COMMIT'); return r } catch (e) { db.exec('ROLLBACK'); throw e }
  }
  const now = () => Date.now()
  const row = (id: string) => db.prepare('SELECT * FROM map_docs WHERE id = ?').get(id) as MapRow | undefined
  const rows = () => db.prepare('SELECT * FROM map_docs WHERE deleted = 0 ORDER BY id').all() as unknown as MapRow[]
  const version = (mapId: string, kind: string, rev: number, doc: string, author: string | null, note = '') => {
    db.prepare('INSERT INTO map_versions (map_id, kind, rev, doc, note, author, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)').run(mapId, kind, rev, doc, note, author, now())
    if (kind === 'autosave') {
      // rascunhos automáticos: guarda só os mais recentes
      db.prepare(`DELETE FROM map_versions WHERE map_id = ? AND kind = 'autosave' AND id NOT IN (SELECT id FROM map_versions WHERE map_id = ? AND kind = 'autosave' ORDER BY id DESC LIMIT ${AUTOSAVE_KEEP})`).run(mapId, mapId)
    }
  }

  // ------------------------------------------------------------ migração: todo mapa do jogo vira documento editável
  // Enquanto um mapa do jogo não foi editado, o documento acompanha o código (ajustes de balanceamento continuam valendo).
  tx(() => {
    for (const id of BUILTIN_IDS) {
      const fresh = JSON.stringify(builtinDoc(id))
      const r = row(id)
      if (!r) {
        db.prepare('INSERT INTO map_docs (id, draft, published, draft_rev, published_rev, updated_at, published_at) VALUES (?, ?, ?, 1, 1, ?, ?)').run(id, fresh, fresh, now(), now())
        version(id, 'migracao', 1, fresh, null, 'Convertido do mapa original do jogo')
        continue
      }
      if (!r.published_edited && r.published !== fresh) db.prepare('UPDATE map_docs SET published = ? WHERE id = ?').run(fresh, id)
      if (!r.draft_edited && r.draft !== fresh) db.prepare('UPDATE map_docs SET draft = ? WHERE id = ?').run(fresh, id)
    }
  })

  // ------------------------------------------------------------ assets
  const assetRows = () => db.prepare('SELECT * FROM editor_assets ORDER BY created_at').all() as unknown as { id: string; name: string; category: string; file: string; fw: number; fh: number; frames: number; ax: number; ay: number; scale: number | null }[]
  const assets = (): CustomAsset[] => assetRows().map((a) => ({
    name: 'custom_' + a.id, label: a.name, file: '../editor-assets/' + a.file, fw: a.fw, fh: a.fh, frames: a.frames, ax: a.ax, ay: a.ay,
    ...(a.scale ? { scale: a.scale } : {}), category: (CATEGORIES as readonly string[]).includes(a.category) ? (a.category as CategoryId) : 'decoracoes',
  }))
  const manifestFrames = new Map<string, number>()
  for (const f of opts.manifest) {
    try { for (const [k, v] of Object.entries(JSON.parse(readFileSync(f, 'utf8')).sprites as Record<string, { frames: number }>)) manifestFrames.set(k, v.frames) } catch { /* sem manifesto */ }
    if (manifestFrames.size) break
  }
  const ctx = (): ValidateCtx => {
    const sprites = new Map(manifestFrames)
    for (const a of assets()) sprites.set(a.name, a.frames)
    const maps = new Map<string, { kind: 'arena' | 'explore'; entries: string[] }>()
    for (const r of rows()) { const d = JSON.parse(r.published ?? r.draft) as MapDoc; maps.set(r.id, { kind: d.kind, entries: d.entries.map((e) => e.id) }) }
    return { sprites, maps }
  }

  // ------------------------------------------------------------ mapas publicados valem no jogo
  const live = () => rows().filter((r) => r.published && (r.published_edited || !isBuiltin(r.id))).map((r) => JSON.parse(r.published!) as MapDoc)
  const applyAll = () => { for (const d of live()) { try { applyDoc(d) } catch (e) { console.error('[editor] mapa', d.id, 'não aplicado:', (e as Error).message) } } }
  // ordem: mapas novos antes (portais e vínculos de região apontam para eles)
  applyAll()

  let hub: Hub | null = null
  const broadcast = (msg: unknown) => { for (const c of hub?.conns ?? []) c.send(msg) }

  // ------------------------------------------------------------ autorização
  const isAdmin = (accountId: string) => !!(db.prepare('SELECT admin FROM accounts WHERE id = ?').get(accountId) as { admin: number } | undefined)?.admin
  function auth(req: IncomingMessage): string {
    const h = req.headers.authorization ?? ''
    const token = h.startsWith('Bearer ') ? h.slice(7).trim() : ''
    const a = token && /^[a-zA-Z0-9-]{16,64}$/.test(token) ? store.accountByToken(token) : null
    if (!a) throw new HttpError(401, 'Sessão inválida')
    if (!isAdmin(a.id)) throw new HttpError(403, 'Acesso restrito à administração')
    return a.id
  }
  const author = (accountId: string) => 'admin:' + accountId.slice(0, 8)

  // ------------------------------------------------------------ operações
  function info(r: MapRow) {
    const d = JSON.parse(r.draft) as MapDoc
    return {
      id: r.id, name: d.name, kind: d.kind, region: d.region, levels: d.levels, n: d.n, theme: d.theme, builtin: isBuiltin(r.id),
      draftRev: r.draft_rev, publishedRev: r.published_rev, draftEdited: !!r.draft_edited, publishedEdited: !!r.published_edited,
      unpublished: r.draft !== r.published, updatedAt: r.updated_at, publishedAt: r.published_at, useFor: d.useFor ?? null,
      entries: d.entries.map((e) => ({ id: e.id, name: e.name })),
    }
  }
  function getMap(id: string) {
    const r = row(id)
    if (!r || r.deleted) throw new HttpError(404, 'Mapa não encontrado')
    return r
  }
  function check(doc: unknown, id: string): MapDoc {
    const v = validateDoc(doc, ctx(), id)
    if (!v.doc) throw new HttpError(422, 'O mapa tem problemas: ' + v.errors.join(' · '), v.errors)
    return v.doc
  }
  // mapa do jogo igual ao original volta a acompanhar o código (atualizações do jogo chegam nele)
  const original = (id: string, json: string) => { if (!isBuiltin(id)) return false; try { return JSON.stringify(check(builtinDoc(id), id)) === json } catch { return false } }
  function saveDraft(id: string, doc: unknown, who: string, kind: 'rascunho' | 'autosave' | 'importacao' | 'restauracao', baseRev?: number, note = '') {
    const r = getMap(id)
    if (baseRev !== undefined && baseRev !== r.draft_rev) throw new HttpError(409, 'O rascunho foi alterado em outra janela. Recarregue o mapa para não sobrescrever.')
    const d = check(doc, id)
    const json = JSON.stringify(d)
    const rev = r.draft_rev + 1
    tx(() => {
      db.prepare('UPDATE map_docs SET draft = ?, draft_rev = ?, draft_edited = ?, updated_at = ?, updated_by = ? WHERE id = ?').run(json, rev, original(id, json) ? 0 : 1, now(), who, id)
      version(id, kind, rev, json, who, note)
    })
    return { rev, info: info(row(id)!) }
  }
  function publish(id: string, who: string) {
    const r = getMap(id)
    const d = check(JSON.parse(r.draft), id) // valida de novo: assets ou mapas de destino podem ter mudado
    const json = JSON.stringify(d)
    const rev = r.published_rev + 1
    tx(() => {
      if (r.published) version(id, 'backup', r.published_rev, r.published, who, 'Versão publicada antes desta')
      db.prepare('UPDATE map_docs SET published = ?, published_rev = ?, published_edited = ?, published_at = ?, published_by = ? WHERE id = ?').run(json, rev, original(id, json) ? 0 : 1, now(), who, id)
      version(id, 'publicacao', rev, json, who)
    })
    const pinned = hub?.pinMap(id) ?? 0 // quem está lutando nesse mapa termina a luta no mapa antigo
    applyDoc(d)
    broadcast({ t: 'maps', docs: [d], assets: assets() })
    return { publishedRev: rev, info: info(row(id)!), pinned }
  }
  function create(body: Record<string, unknown>, who: string) {
    const id = String(body.id ?? '')
    if (!/^[a-z0-9][a-z0-9_-]{1,31}$/.test(id)) throw new HttpError(422, 'Id inválido: use letras minúsculas, números, _ e - (2 a 32)')
    if (row(id) || MAPS[id]) throw new HttpError(409, 'Já existe um mapa com esse id')
    const name = String(body.name ?? '').trim().slice(0, 40) || id
    let doc: MapDoc
    if (typeof body.from === 'string' && body.from) {
      const src = getMap(body.from)
      doc = { ...JSON.parse(src.draft), id, name, useFor: null }
      // cópia não leva NPCs com função nem o portal das caçadas (são da vila)
      if (body.from === 'vila') doc.npcs = doc.npcs.filter((p) => p.role === 'conversa')
    } else {
      const kind = body.kind === 'explore' ? 'explore' : 'arena'
      const theme = THEMES.includes(body.theme as Theme) ? (body.theme as Theme) : 'breu'
      const n = kind === 'arena' ? 8 : Math.max(6, Math.min(16, Math.round(Number(body.n) || 10)))
      doc = newDoc(id, name, kind, theme, n)
    }
    const d = check(doc, id)
    const json = JSON.stringify(d)
    tx(() => {
      db.prepare('INSERT INTO map_docs (id, draft, published, draft_rev, published_rev, draft_edited, updated_at, updated_by) VALUES (?, ?, NULL, 1, 0, 1, ?, ?)').run(id, json, now(), who)
      version(id, 'criacao', 1, json, who, typeof body.from === 'string' && body.from ? 'Duplicado de ' + body.from : 'Mapa novo')
    })
    return { info: info(row(id)!) }
  }
  function remove(id: string, confirm: unknown, who: string) {
    const r = getMap(id)
    if (confirm !== id) throw new HttpError(422, 'Confirme digitando o id do mapa')
    const docs = rows().map((x) => JSON.parse(x.published ?? x.draft) as MapDoc).concat(rows().map((x) => JSON.parse(x.draft) as MapDoc))
    const deps = [...new Set(dependenciesOf(id, docs))]
    if (deps.length) throw new HttpError(409, 'Este mapa não pode ser excluído: ' + deps.join(' · '), deps)
    tx(() => {
      version(id, 'exclusao', r.draft_rev, r.draft, who, 'Mapa excluído (cópia de segurança)')
      db.prepare('UPDATE map_docs SET deleted = 1, updated_at = ?, updated_by = ? WHERE id = ?').run(now(), who, id)
    })
    dropDoc(id)
    broadcast({ t: 'mapDropped', id })
    return { ok: true }
  }
  function revert(id: string, who: string) {
    if (!isBuiltin(id)) throw new HttpError(422, 'Só mapas do jogo têm versão original')
    return saveDraft(id, builtinDoc(id), who, 'restauracao', undefined, 'Original do jogo')
  }

  // ------------------------------------------------------------ PNG transparente
  function pngInfo(buf: Buffer) {
    const sig = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]
    if (buf.length < 45 || sig.some((b, i) => buf[i] !== b)) throw new HttpError(422, 'O arquivo não é um PNG')
    let p = 8, w = 0, h = 0, colorType = -1, trns = false, end = false
    while (p + 8 <= buf.length) {
      const len = buf.readUInt32BE(p), type = buf.toString('latin1', p + 4, p + 8)
      if (p + 12 + len > buf.length) throw new HttpError(422, 'PNG corrompido')
      if (type === 'IHDR') { w = buf.readUInt32BE(p + 8); h = buf.readUInt32BE(p + 12); colorType = buf[p + 17] }
      if (type === 'tRNS') trns = true
      if (type === 'IEND') { end = true; break }
      p += 12 + len
    }
    if (!end || !w || !h) throw new HttpError(422, 'PNG incompleto')
    if (w > 1024 || h > 1024) throw new HttpError(422, 'Imagem grande demais (até 1024×1024)')
    if (!(colorType === 6 || colorType === 4 || trns)) throw new HttpError(422, 'O PNG precisa ter transparência (canal alfa)')
    return { w, h }
  }
  async function importAsset(req: IncomingMessage, url: URL, who: string) {
    const buf = await body(req, MAX_PNG)
    const { w, h } = pngInfo(buf)
    const frames = Math.max(1, Math.min(16, Math.round(Number(url.searchParams.get('frames')) || 1)))
    if (w % frames) throw new HttpError(422, `A largura (${w}) precisa dividir em ${frames} quadros iguais`)
    const fw = w / frames
    const name = (url.searchParams.get('name') ?? '').replace(/[\u0000-\u001f\u007f<>]/g, '').trim().slice(0, 40) || 'Asset importado'
    const cat = url.searchParams.get('category') ?? 'decoracoes'
    if (!(CATEGORIES as readonly string[]).includes(cat)) throw new HttpError(422, 'Categoria inválida')
    const ax = clampInt(url.searchParams.get('ax'), 0, fw, Math.round(fw / 2))
    const ay = clampInt(url.searchParams.get('ay'), 0, h, h - 2)
    const scale = Number(url.searchParams.get('scale')) || 1
    if (scale < 0.1 || scale > 4) throw new HttpError(422, 'Escala entre 0,1 e 4')
    const id = randomBytes(6).toString('hex')
    const file = id + '.png'
    await writeFile(join(opts.assetsDir, file), buf)
    db.prepare('INSERT INTO editor_assets (id, name, category, file, fw, fh, frames, ax, ay, scale, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
      .run(id, name, cat, file, fw, h, frames, ax, ay, scale === 1 ? null : scale, who, now())
    const a = assets().find((x) => x.name === 'custom_' + id)!
    broadcast({ t: 'assets', assets: assets() })
    return { asset: a }
  }
  function updateAsset(id: string, b: Record<string, unknown>) {
    const a = assetRows().find((x) => x.id === id)
    if (!a) throw new HttpError(404, 'Asset não encontrado')
    const name = typeof b.name === 'string' ? b.name.replace(/[\u0000-\u001f\u007f<>]/g, '').trim().slice(0, 40) || a.name : a.name
    const cat = typeof b.category === 'string' && (CATEGORIES as readonly string[]).includes(b.category) ? b.category : a.category
    const ax = clampInt(b.ax, 0, a.fw, a.ax), ay = clampInt(b.ay, 0, a.fh, a.ay)
    const scale = b.scale === undefined ? a.scale : Number(b.scale)
    if (scale !== null && (!(scale >= 0.1) || scale > 4)) throw new HttpError(422, 'Escala entre 0,1 e 4')
    db.prepare('UPDATE editor_assets SET name = ?, category = ?, ax = ?, ay = ?, scale = ? WHERE id = ?').run(name, cat, ax, ay, scale === 1 ? null : scale, id)
    broadcast({ t: 'assets', assets: assets() })
    return { asset: assets().find((x) => x.name === 'custom_' + id) }
  }
  async function deleteAsset(id: string, confirm: unknown) {
    const a = assetRows().find((x) => x.id === id)
    if (!a) throw new HttpError(404, 'Asset não encontrado')
    if (confirm !== id) throw new HttpError(422, 'Confirme a exclusão')
    const name = 'custom_' + id
    const used = rows().filter((r) => r.draft.includes(`"${name}"`) || r.draft.includes(`"${name}@`) || r.published?.includes(`"${name}"`) || r.published?.includes(`"${name}@`)).map((r) => (JSON.parse(r.draft) as MapDoc).name)
    if (used.length) throw new HttpError(409, 'Asset em uso nos mapas: ' + used.join(', '), used)
    db.prepare('DELETE FROM editor_assets WHERE id = ?').run(id)
    await unlink(join(opts.assetsDir, a.file)).catch(() => {})
    broadcast({ t: 'assets', assets: assets() })
    return { ok: true }
  }

  // ------------------------------------------------------------ HTTP
  async function handle(req: IncomingMessage, res: ServerResponse): Promise<boolean> {
    const url = new URL(req.url ?? '/', 'http://x')
    // arte importada: pública (os mapas publicados a usam), só arquivos com o nome gerado pelo servidor
    const art = /^\/editor-assets\/([a-f0-9]{12}\.png)$/.exec(url.pathname)
    if (art && req.method === 'GET') {
      try {
        const buf = await readFile(join(opts.assetsDir, art[1]))
        res.writeHead(200, { 'content-type': 'image/png', 'cache-control': 'public, max-age=3600', 'x-content-type-options': 'nosniff' }).end(buf)
      } catch { res.writeHead(404).end() }
      return true
    }
    if (!url.pathname.startsWith('/api/editor/')) return false
    const send = (code: number, data: unknown) => { res.writeHead(code, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' }).end(JSON.stringify(data)) }
    try {
      const who = auth(req)
      const by = author(who)
      const path = url.pathname.slice('/api/editor/'.length).split('/').map(decodeURIComponent)
      const m = req.method ?? 'GET'
      const json = async () => { const b = JSON.parse((await body(req, MAX_JSON)).toString('utf8') || '{}'); if (!b || typeof b !== 'object' || Array.isArray(b)) throw new HttpError(400, 'Corpo inválido'); return b as Record<string, unknown> }
      if (path[0] === 'maps' && path.length === 1) {
        if (m === 'GET') return send(200, { maps: rows().map(info), assets: assets() }), true
        if (m === 'POST') return send(200, create(await json(), by)), true
      }
      if (path[0] === 'maps' && path[1]) {
        const id = path[1]
        const op = path[2] ?? ''
        if (m === 'GET' && !op) { const r = getMap(id); return send(200, { info: info(r), draft: JSON.parse(r.draft), published: r.published ? JSON.parse(r.published) : null }), true }
        if (m === 'PUT' && op === 'draft') { const b = await json(); return send(200, saveDraft(id, b.doc, by, b.autosave ? 'autosave' : 'rascunho', typeof b.baseRev === 'number' ? b.baseRev : undefined)), true }
        if (m === 'POST' && op === 'publish') return send(200, publish(id, by)), true
        if (m === 'POST' && op === 'rename') {
          const b = await json(); const r = getMap(id); const d = JSON.parse(r.draft) as MapDoc
          d.name = String(b.name ?? '').trim().slice(0, 40)
          if (!d.name) throw new HttpError(422, 'Nome vazio')
          return send(200, saveDraft(id, d, by, 'rascunho', undefined, 'Renomeado')), true
        }
        if (m === 'POST' && op === 'delete') { const b = await json(); return send(200, remove(id, b.confirm, by)), true }
        if (m === 'POST' && op === 'revert') return send(200, revert(id, by)), true
        if (m === 'POST' && op === 'import') { const b = await json(); const d = { ...(b.doc as object), id }; return send(200, saveDraft(id, d, by, 'importacao', undefined, 'Importado de JSON')), true }
        if (m === 'POST' && op === 'restore') {
          const b = await json(); const v = db.prepare('SELECT * FROM map_versions WHERE id = ? AND map_id = ?').get(Number(b.version), id) as { doc: string; kind: string; created_at: number } | undefined
          if (!v) throw new HttpError(404, 'Versão não encontrada')
          return send(200, saveDraft(id, JSON.parse(v.doc), by, 'restauracao', undefined, `Restaurado de ${v.kind} (${new Date(v.created_at).toLocaleString('pt-BR')})`)), true
        }
        if (m === 'GET' && op === 'versions') {
          getMap(id)
          const list = db.prepare('SELECT id, kind, rev, note, author, created_at FROM map_versions WHERE map_id = ? ORDER BY id DESC LIMIT 200').all(id)
          return send(200, { versions: list }), true
        }
        if (m === 'GET' && op === 'version') {
          const v = db.prepare('SELECT doc FROM map_versions WHERE id = ? AND map_id = ?').get(Number(url.searchParams.get('v')), id) as { doc: string } | undefined
          if (!v) throw new HttpError(404, 'Versão não encontrada')
          return send(200, { doc: JSON.parse(v.doc) }), true
        }
        if (m === 'GET' && op === 'export') {
          const r = getMap(id); const which = url.searchParams.get('qual') === 'publicado' && r.published ? r.published : r.draft
          res.writeHead(200, { 'content-type': 'application/json; charset=utf-8', 'content-disposition': `attachment; filename="mapa-${id}.json"`, 'cache-control': 'no-store' }).end(JSON.stringify(JSON.parse(which), null, 2))
          return true
        }
      }
      if (path[0] === 'assets') {
        if (m === 'GET' && path.length === 1) return send(200, { assets: assets() }), true
        if (m === 'POST' && path.length === 1) return send(200, await importAsset(req, url, by)), true
        if (m === 'POST' && path[1] && path[2] === 'delete') { const b = await json(); return send(200, await deleteAsset(path[1], b.confirm)), true }
        if (m === 'POST' && path[1] && !path[2]) return send(200, updateAsset(path[1], await json())), true
      }
      send(404, { error: 'Rota desconhecida' })
    } catch (e) {
      if (e instanceof HttpError) send(e.code, { error: e.message, details: e.details })
      else { console.error('[editor]', e); send(500, { error: 'Erro interno' }) }
    }
    return true
  }

  return {
    handle,
    isAdmin,
    attach(h: Hub) { hub = h },
    hooks: {
      isAdmin,
      published: () => ({ maps: live(), assets: assets() }),
      draft: (mapId: string) => { const r = row(mapId); return r && !r.deleted ? (JSON.parse(r.draft) as MapDoc) : null },
    },
  }
}

export class HttpError extends Error {
  code: number; details?: unknown
  constructor(code: number, msg: string, details?: unknown) { super(msg); this.code = code; this.details = details }
}
function clampInt(v: unknown, min: number, max: number, def: number) {
  const n = Math.round(Number(v))
  return v === null || v === undefined || v === '' || !Number.isFinite(n) ? def : Math.max(min, Math.min(max, n))
}
function body(req: IncomingMessage, max: number): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const parts: Buffer[] = []
    let size = 0
    req.on('data', (c: Buffer) => {
      size += c.length
      if (size > max) { reject(new HttpError(413, 'Arquivo grande demais')); req.destroy(); return }
      parts.push(c)
    })
    req.on('end', () => resolve(Buffer.concat(parts)))
    req.on('error', reject)
  })
}
export const manifestPaths = (root: string) => [join(root, 'client', 'public', 'assets', 'manifest.json'), join(root, 'dist', 'assets', 'manifest.json')].filter((f) => existsSync(f))
