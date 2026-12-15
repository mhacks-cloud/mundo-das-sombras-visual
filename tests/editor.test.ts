// Editor de Mundo: migração dos mapas, validação, API administrativa (permissões no servidor), publicação persistente,
// portais/dependências, assets PNG e teste de mapa sem recompensas.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createServer, type Server } from 'node:http'
import { deflateSync } from 'node:zlib'
import { Hub, type Conn, type RoomState } from '../shared/hub.ts'
import { openStore } from '../server/db.ts'
import { createWorld, manifestPaths } from '../server/world.ts'
import { MAPS, standable } from '../shared/maps.ts'
import { migrate, compile, validateDoc, BUILTIN_IDS, newDoc, builtinDoc, type MapDoc } from '../shared/mapdoc.ts'
import { current } from '../shared/rules.ts'
import { planHero } from '../shared/ai.ts'
import { CLASS_ORDER } from '../shared/data.ts'

const ROOT = join(import.meta.dirname, '..')
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))
const seeded = (seed = 7) => { let s = seed; return () => ((s = (s * 16807) % 2147483647) / 2147483647) }

type Client = Conn & { room?: RoomState; token?: string; errors: string[]; msgs: any[]; char?: any; village?: any; welcome?: any }
function client(hub: Hub): Client {
  const c: Client = {
    errors: [], msgs: [],
    send(m: any) {
      const msg = JSON.parse(JSON.stringify(m))
      c.msgs.push(msg)
      if (msg.t === 'room') c.room = msg.room
      if (msg.t === 'welcome') { c.token = msg.token; c.welcome = msg }
      if (msg.t === 'char') c.char = msg.character
      if (msg.t === 'village') { c.village = msg; c.room = undefined }
      if (msg.t === 'error') c.errors.push(msg.msg)
    },
  }
  hub.connect(c)
  return c
}
function fresh(hub: Hub, name: string, token?: string) {
  const c = client(hub)
  hub.handle(c, { t: 'hello', token })
  hub.handle(c, { t: 'create', name, classe: CLASS_ORDER[0], look: 'violeta' })
  hub.handle(c, { t: 'tutorial', step: 'skip' })
  return c
}
// servidor completo (banco em arquivo, mundo, hub e HTTP) — reabrir o mesmo arquivo simula reiniciar o jogo
function boot(file: string) {
  const store = openStore(file)
  const world = createWorld(store.db, store, { root: ROOT, assetsDir: join(file + '-assets'), manifest: manifestPaths(ROOT) })
  const hub = new Hub(store, { coop: false, delay: () => 1, rand: seeded(5), world: world.hooks })
  world.attach(hub)
  const server: Server = createServer((req, res) => { void world.handle(req, res).then((h) => { if (!h) res.writeHead(404).end() }) })
  return new Promise<{ store: typeof store; world: typeof world; hub: Hub; base: string; close: () => Promise<void> }>((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      const port = (server.address() as { port: number }).port
      resolve({ store, world, hub, base: `http://127.0.0.1:${port}`, close: () => new Promise((r) => { server.close(() => { store.db.close(); r() }); server.closeAllConnections() }) })
    })
  })
}
async function api(base: string, token: string | null, method: string, path: string, body?: unknown, raw?: Buffer) {
  const r = await fetch(base + '/api/editor/' + path, {
    method,
    headers: { ...(token ? { authorization: 'Bearer ' + token } : {}), ...(raw ? { 'content-type': 'image/png' } : body !== undefined ? { 'content-type': 'application/json' } : {}) },
    body: raw ? new Uint8Array(raw) : body !== undefined ? JSON.stringify(body) : undefined,
  })
  return { status: r.status, json: await r.json().catch(() => ({})) as any }
}
function makeAdmin(store: ReturnType<typeof openStore>, c: Client) {
  store.db.prepare('UPDATE accounts SET admin = 1 WHERE id = ?').run(c.accountId!)
}
// PNG RGBA mínimo (w×h, quadrado colorido com borda transparente)
function png(w: number, h: number, alpha = true) {
  const crc = (buf: Buffer) => { let c = ~0; for (const b of buf) { c ^= b; for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1)) } return ~c >>> 0 }
  const chunk = (type: string, data: Buffer) => { const len = Buffer.alloc(4); len.writeUInt32BE(data.length); const td = Buffer.concat([Buffer.from(type, 'latin1'), data]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([len, td, c]) }
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = alpha ? 6 : 2
  const bpp = alpha ? 4 : 3
  const raw = Buffer.alloc((w * bpp + 1) * h)
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const o = y * (w * bpp + 1) + 1 + x * bpp; raw[o] = 200; raw[o + 1] = 80; raw[o + 2] = 40; if (alpha) raw[o + 3] = x > 0 && y > 0 && x < w - 1 && y < h - 1 ? 255 : 0 }
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))])
}
const ctx = () => {
  const sprites = new Map<string, number>()
  for (const name of ['tree', 'floor', 'floor_breu', 'floor_vila', 'warrior', 'merchant', 'scout', 'smith', 'walls_vila', 'walls_breu', 'slab_l', 'slab_r', 'slab_l_vila', 'slab_r_vila', 'slab_l_breu', 'slab_r_breu']) sprites.set(name, 4)
  return sprites
}

test('migração: os 30 mapas do jogo viram documentos e voltam idênticos (colisão, posições, criaturas, NPCs)', () => {
  assert.equal(BUILTIN_IDS.size, 30)
  for (const id of BUILTIN_IDS) {
    const m = MAPS[id]
    const back = compile(migrate(m))
    assert.deepEqual(back.rows, m.rows, `${id}: colisão`)
    assert.deepEqual(back.hero, m.hero, `${id}: início do herói`)
    assert.deepEqual(back.allies, m.allies, `${id}: vagas do grupo`)
    assert.deepEqual(back.enemyZone, m.enemyZone, `${id}: área das criaturas`)
    assert.deepEqual(back.goal ?? null, m.goal ?? null, `${id}: objetivo`)
    assert.deepEqual(back.npcs ?? [], m.npcs ?? [], `${id}: NPCs`)
    assert.ok(migrate(m).objects.length >= m.props.length, `${id}: objetos`)
    for (let y = 0; y < m.n; y++) for (let x = 0; x < m.n; x++) assert.equal(standable(back, x, y), standable(m, x, y), `${id} ${x},${y}`)
  }
  // a vila mantém os vínculos de NPCs com função (loja, caçadas, capítulo, oficina)
  const vila = builtinDoc('vila')
  assert.deepEqual(vila.npcs.map((n) => [n.id, n.role]), [['mercador', 'mercador'], ['batedora', 'batedora'], ['lia', 'lia'], ['ivo', 'ivo']])
  assert.ok(vila.portals.some((p) => p.to === 'cacadas'))
})

test('validação: o servidor recusa documentos quebrados e respeita as regras do jogo', () => {
  const sprites = ctx()
  const maps = new Map<string, { kind: 'arena' | 'explore'; entries: string[] }>([['vila', { kind: 'explore', entries: ['spawn', 'retorno'] }]])
  const ok = newDoc('teste', 'Teste', 'explore', 'vila', 8)
  ok.terrain = ok.terrain.map((r) => r.map(() => 'floor_vila'))
  ok.walls = 'walls_vila'; ok.slab = ['slab_l_vila', 'slab_r_vila']
  assert.ok(validateDoc(ok, { sprites, maps }, 'teste').doc, JSON.stringify(validateDoc(ok, { sprites, maps }, 'teste').errors))
  const bad = (f: (d: MapDoc) => void) => { const d = JSON.parse(JSON.stringify(ok)); f(d); return validateDoc(d, { sprites, maps }, 'teste') }
  assert.ok(bad((d) => { d.objects.push({ id: 'o1', kind: 'nao_existe', x: 1, y: 1, layer: 'decoracoes' }) }).errors.length, 'sprite inexistente')
  assert.ok(bad((d) => { d.n = 40 }).errors.length, 'tamanho fora do limite')
  assert.ok(bad((d) => { d.entries = [] }).errors.length, 'mapa de andar sem entrada')
  assert.ok(bad((d) => { d.portals.push({ id: 'p', name: 'P', cells: [[1, 1]], to: 'mapa', map: 'nao-existe' }) }).errors.length, 'portal para mapa inexistente')
  assert.ok(bad((d) => { d.npcs.push({ id: 'npc9', name: 'Falsa Lia', sprite: 'warrior', x: 2, y: 2, facing: 1, stand: [3, 2], role: 'lia' }) }).errors.length, 'função da Lia (capítulo e contratação) só no NPC dela')
  assert.ok(bad((d) => { d.npcs.push({ id: 'npc9', name: 'Guarda', sprite: 'warrior', x: 2, y: 2, facing: 1, stand: [20, 2], role: 'conversa' }) }).errors.length, 'casa de conversa fora do mapa')
  assert.ok(bad((d) => { d.rows[0] = '<script>' }).errors.length, 'colisão com caracteres inválidos')
  const extra = validateDoc({ ...ok, hack: 'x', objects: [{ id: 'o1', kind: 'tree', x: 1, y: 1, layer: 'decoracoes', onclick: 'alert(1)' }] }, { sprites, maps }, 'teste')
  assert.ok(extra.doc && !('hack' in extra.doc) && !('onclick' in extra.doc.objects[0]), 'campos desconhecidos são descartados')
  // arena: criaturas e vagas válidas, sem NPCs
  const arena = newDoc('arena-t', 'Arena', 'arena', 'breu', 8)
  arena.terrain = arena.terrain.map((r) => r.map(() => 'floor_breu')); arena.walls = 'walls_breu'; arena.slab = ['slab_l_breu', 'slab_r_breu']
  assert.ok(validateDoc(arena, { sprites, maps }, 'arena-t').doc, JSON.stringify(validateDoc(arena, { sprites, maps }, 'arena-t').errors))
  const a2 = JSON.parse(JSON.stringify(arena)); a2.npcs = [{ id: 'x', name: 'X', sprite: 'warrior', x: 4, y: 4, facing: 1, stand: [5, 4] }]
  assert.ok(validateDoc(a2, { sprites, maps }, 'arena-t').errors.length, 'arena não tem NPCs')
  const a3 = JSON.parse(JSON.stringify(arena)); a3.spawns[0].creature = 'dragao_inventado'
  assert.ok(validateDoc(a3, { sprites, maps }, 'arena-t').errors.length, 'criatura inexistente')
  // a vila sem a Odete quebraria a loja e o tutorial
  const vila = builtinDoc('vila')
  const vctx = { sprites: new Map([...collectSprites(vila)].map((n) => [n, 8] as [string, number])), maps }
  assert.ok(validateDoc(vila, vctx, 'vila').doc, JSON.stringify(validateDoc(vila, vctx, 'vila').errors))
  const semOdete = JSON.parse(JSON.stringify(vila)); semOdete.npcs = semOdete.npcs.filter((n: { id: string }) => n.id !== 'mercador')
  assert.ok(validateDoc(semOdete, vctx, 'vila').errors.some((e) => /Odete|mercador/i.test(e)), 'NPC essencial não pode sumir')
})
function collectSprites(d: MapDoc) {
  const s = new Set<string>([d.walls, ...d.slab])
  for (const g of [d.terrain, d.floor]) for (const r of g) for (const v of r) if (v) s.add(v.split('@')[0])
  for (const o of d.objects) s.add(o.kind)
  for (const n of d.npcs) s.add(n.sprite)
  return s
}

test('API do editor: só administradores, validação no servidor, rascunho, publicação e reinício do jogo', async () => {
  const file = join(mkdtempSync(join(tmpdir(), 'mds-ed-')), 'mundo.sqlite')
  let srv = await boot(file)
  const admin = fresh(srv.hub, 'Mestra')
  const jogador = fresh(srv.hub, 'Comum')
  makeAdmin(srv.store, admin)
  // sem sessão, sessão de jogador comum e token malformado: nada passa
  assert.equal((await api(srv.base, null, 'GET', 'maps')).status, 401)
  assert.equal((await api(srv.base, 'x'.repeat(10), 'GET', 'maps')).status, 401)
  assert.equal((await api(srv.base, jogador.token!, 'GET', 'maps')).status, 403)
  assert.equal((await api(srv.base, jogador.token!, 'PUT', 'maps/vila/draft', { doc: {} })).status, 403)
  assert.equal((await api(srv.base, jogador.token!, 'POST', 'maps/vila/publish')).status, 403)
  assert.equal((await api(srv.base, jogador.token!, 'POST', 'assets?name=x&category=decoracoes', undefined, png(8, 8))).status, 403)
  // jogador comum também não usa as operações de editor pelo WebSocket
  srv.hub.handle(jogador, { t: 'editor', op: 'test', map: 'trilha' })
  assert.match(jogador.errors.at(-1)!, /administração/)
  assert.equal(jogador.welcome.admin, false)

  const list = await api(srv.base, admin.token!, 'GET', 'maps')
  assert.equal(list.status, 200)
  assert.equal(list.json.maps.length, 30, 'todos os mapas do jogo aparecem no editor')
  assert.ok(!JSON.stringify(list.json).includes(admin.token!), 'nenhum token na resposta')

  // edita a Trilha (Bosque do Breu): árvore nova com colisão
  const trilha = (await api(srv.base, admin.token!, 'GET', 'maps/trilha')).json
  const doc = trilha.draft as MapDoc
  const free = (() => { for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) if (doc.rows[y][x] === '.' && !doc.enemyZone.some((c) => c[0] === x && c[1] === y) && !(doc.hero[0] === x && doc.hero[1] === y) && !doc.allies.some((c) => c[0] === x && c[1] === y)) return [x, y]; throw new Error('sem casa livre') })()
  doc.objects.push({ id: 'arvore-teste', kind: 'tree', x: free[0], y: free[1], layer: 'decoracoes', collision: true })
  // documento quebrado: recusado com a lista de problemas, nada gravado
  const broken = JSON.parse(JSON.stringify(doc)); broken.hero = [99, 99]
  const r422 = await api(srv.base, admin.token!, 'PUT', 'maps/trilha/draft', { doc: broken, baseRev: trilha.info.draftRev })
  assert.equal(r422.status, 422)
  assert.ok(Array.isArray(r422.json.details) && r422.json.details.length)
  const saved = await api(srv.base, admin.token!, 'PUT', 'maps/trilha/draft', { doc, baseRev: trilha.info.draftRev })
  assert.equal(saved.status, 200)
  // outra janela com a revisão antiga não sobrescreve
  assert.equal((await api(srv.base, admin.token!, 'PUT', 'maps/trilha/draft', { doc, baseRev: trilha.info.draftRev })).status, 409)
  // rascunho não muda o jogo; publicar muda
  assert.ok(standable(MAPS.trilha, free[0], free[1]), 'rascunho ainda não vale no jogo')
  assert.equal((await api(srv.base, admin.token!, 'POST', 'maps/trilha/publish')).status, 200)
  assert.ok(!standable(MAPS.trilha, free[0], free[1]), 'publicado: a árvore bloqueia a casa no jogo')
  assert.ok(admin.msgs.some((m) => m.t === 'maps' && m.docs[0].id === 'trilha'), 'clientes recebem o mapa publicado')
  // histórico: migração, rascunho, cópia da publicada e publicação
  const versions = (await api(srv.base, admin.token!, 'GET', 'maps/trilha/versions')).json.versions as { kind: string }[]
  for (const k of ['migracao', 'rascunho', 'backup', 'publicacao']) assert.ok(versions.some((v) => v.kind === k), 'versão ' + k)

  // mapas essenciais não são excluídos
  const del = await api(srv.base, admin.token!, 'POST', 'maps/trilha/delete', { confirm: 'trilha' })
  assert.equal(del.status, 409)

  // mapa novo de andar + portal da vila até ele
  const created = await api(srv.base, admin.token!, 'POST', 'maps', { id: 'trilha-norte', name: 'Trilha do Norte', kind: 'explore', theme: 'breu', n: 9 })
  assert.equal(created.status, 200, JSON.stringify(created.json))
  assert.equal((await api(srv.base, admin.token!, 'POST', 'maps', { id: 'trilha-norte', name: 'De novo', kind: 'explore', theme: 'breu', n: 9 })).status, 409, 'id repetido')
  assert.equal((await api(srv.base, admin.token!, 'POST', 'maps', { id: '../etc', name: 'x', kind: 'explore', theme: 'breu', n: 9 })).status, 422, 'id inválido')
  const norte = (await api(srv.base, admin.token!, 'GET', 'maps/trilha-norte')).json.draft as MapDoc
  norte.npcs.push({ id: 'npc1', name: 'Lenhador', sprite: 'warrior', x: 4, y: 4, facing: -1, stand: [5, 4], role: 'conversa', dialog: 'Cuidado com as raízes.', patrol: [[2, 2], [6, 2]] })
  assert.equal((await api(srv.base, admin.token!, 'PUT', 'maps/trilha-norte/draft', { doc: norte })).status, 200)
  assert.equal((await api(srv.base, admin.token!, 'POST', 'maps/trilha-norte/publish')).status, 200)
  const vila = (await api(srv.base, admin.token!, 'GET', 'maps/vila')).json.draft as MapDoc
  const cell = (() => { for (let y = 9; y >= 0; y--) for (let x = 0; x < 10; x++) if (standable(MAPS.vila, x, y) && !vila.npcs.some((n) => n.x === x && n.y === y)) return [x, y] as [number, number]; throw new Error('sem casa') })()
  vila.portals.push({ id: 'norte', name: 'Para o norte', cells: [cell], to: 'mapa', map: 'trilha-norte', entry: norte.entries[0].id })
  assert.equal((await api(srv.base, admin.token!, 'PUT', 'maps/vila/draft', { doc: vila })).status, 200)
  assert.equal((await api(srv.base, admin.token!, 'POST', 'maps/vila/publish')).status, 200)
  assert.equal(MAPS.vila.portals!.find((p) => p.id === 'norte')!.map, 'trilha-norte')
  assert.equal(MAPS.vila.npcs!.length, 4, 'NPCs da vila preservados')
  // o mapa usado por um portal não pode ser excluído
  const dep = await api(srv.base, admin.token!, 'POST', 'maps/trilha-norte/delete', { confirm: 'trilha-norte' })
  assert.equal(dep.status, 409)
  assert.match(dep.json.error, /portal|Vila/i)
  assert.equal((await api(srv.base, admin.token!, 'POST', 'maps/trilha-norte/delete', { confirm: 'errado' })).status, 422, 'exclusão pede confirmação')

  // reinício do jogo: tudo continua publicado
  await srv.close()
  srv = await boot(file)
  assert.ok(MAPS['trilha-norte'], 'mapa novo volta depois de reiniciar')
  assert.equal(MAPS['trilha-norte'].npcs![0].name, 'Lenhador')
  assert.ok(!standable(MAPS.trilha, free[0], free[1]), 'edição da Trilha volta depois de reiniciar')
  assert.ok(MAPS.vila.portals!.some((p) => p.id === 'norte'))
  const again = fresh(srv.hub, 'Outro')
  assert.ok(again.welcome.maps.some((d: MapDoc) => d.id === 'trilha-norte'), 'novos jogadores recebem os mapas publicados')

  // restaurar o original do jogo e publicar desfaz a edição
  const admin2 = client(srv.hub); srv.hub.handle(admin2, { t: 'hello', token: admin.token })
  assert.equal(admin2.welcome.admin, true)
  assert.equal((await api(srv.base, admin.token!, 'POST', 'maps/trilha/revert')).status, 200)
  assert.equal((await api(srv.base, admin.token!, 'POST', 'maps/trilha/publish')).status, 200)
  assert.ok(standable(MAPS.trilha, free[0], free[1]), 'original restaurado')
  const info = (await api(srv.base, admin.token!, 'GET', 'maps/trilha')).json.info
  assert.equal(info.publishedEdited, false, 'igual ao original: volta a acompanhar o código do jogo')
  assert.equal(info.draftEdited, false)
  await srv.close()
})

test('assets: PNG transparente importado, validado e excluído só quando ninguém usa', async () => {
  const file = join(mkdtempSync(join(tmpdir(), 'mds-ed-')), 'mundo.sqlite')
  const srv = await boot(file)
  const admin = fresh(srv.hub, 'Mestra')
  makeAdmin(srv.store, admin)
  assert.equal((await api(srv.base, admin.token!, 'POST', 'assets?name=Caixa&category=decoracoes', undefined, Buffer.from('nada a ver'))).status, 422, 'não é PNG')
  assert.equal((await api(srv.base, admin.token!, 'POST', 'assets?name=Caixa&category=decoracoes', undefined, png(16, 16, false))).status, 422, 'PNG sem transparência')
  assert.equal((await api(srv.base, admin.token!, 'POST', 'assets?name=Caixa&category=decoracoes&frames=3', undefined, png(16, 16))).status, 422, 'quadros que não dividem a largura')
  const up = await api(srv.base, admin.token!, 'POST', 'assets?name=Caixa%20velha&category=decoracoes&frames=2', undefined, png(32, 20))
  assert.equal(up.status, 200, JSON.stringify(up.json))
  const a = up.json.asset
  assert.equal(a.frames, 2); assert.equal(a.fw, 16); assert.equal(a.label, 'Caixa velha')
  const id = a.name.replace('custom_', '')
  assert.ok(existsSync(join(file + '-assets', id + '.png')), 'arquivo gravado')
  // serve o PNG
  const img = await fetch(srv.base + '/editor-assets/' + id + '.png')
  assert.equal(img.status, 200)
  assert.equal(img.headers.get('content-type'), 'image/png')
  // usado num mapa: não exclui
  const d = (await api(srv.base, admin.token!, 'GET', 'maps/cripta')).json.draft as MapDoc
  d.objects.push({ id: 'caixa', kind: a.name, x: 1, y: 1, layer: 'decoracoes' })
  assert.equal((await api(srv.base, admin.token!, 'PUT', 'maps/cripta/draft', { doc: d })).status, 200, 'asset importado vale na hora')
  assert.equal((await api(srv.base, admin.token!, 'POST', `assets/${id}/delete`, { confirm: id })).status, 409)
  d.objects.pop()
  await api(srv.base, admin.token!, 'PUT', 'maps/cripta/draft', { doc: d })
  assert.equal((await api(srv.base, admin.token!, 'POST', `assets/${id}/delete`, { confirm: 'outro' })).status, 422, 'pede confirmação')
  assert.equal((await api(srv.base, admin.token!, 'POST', `assets/${id}/delete`, { confirm: id })).status, 200)
  assert.ok(!existsSync(join(file + '-assets', id + '.png')), 'arquivo apagado')
  await srv.close()
})

test('teste de mapa: combate real com o rascunho, sem XP, ouro, itens ou poções, e nada salvo', async () => {
  const file = join(mkdtempSync(join(tmpdir(), 'mds-ed-')), 'mundo.sqlite')
  const srv = await boot(file)
  const admin = fresh(srv.hub, 'Mestra')
  makeAdmin(srv.store, admin)
  // herói forte para vencer rápido
  srv.store.grantOnce(admin.pid!, 'forte', (c) => { c.level = 40; c.hpMax = 900; c.atk = 400 })
  srv.hub.handle(admin, { t: 'select', hero: admin.pid! })
  const before = JSON.parse(JSON.stringify(admin.char))
  // rascunho da Trilha com um único rato (respawn desligado)
  const d = (await api(srv.base, admin.token!, 'GET', 'maps/trilha')).json.draft as MapDoc
  d.spawns = [{ id: 's1', creature: 'rato_breu', count: 1, at: [d.enemyZone[0]], when: 'sempre' }]
  assert.equal((await api(srv.base, admin.token!, 'PUT', 'maps/trilha/draft', { doc: d })).status, 200)
  srv.hub.handle(admin, { t: 'editor', op: 'test', map: 'trilha', region: 'trilha' })
  assert.deepEqual(admin.errors, [])
  const room = admin.room!
  assert.ok(room.test, 'sala de teste')
  assert.equal(room.battle.units.filter((u) => u.team === 'enemy').length, 1, 'criaturas do rascunho')
  assert.ok(admin.msgs.some((m) => m.t === 'testMap'), 'cliente recebe o rascunho para desenhar')
  // loja e progresso ficam bloqueados durante o teste
  srv.hub.handle(admin, { t: 'buy', item: 'pocao_vida', qty: 1 })
  assert.match(admin.errors.at(-1)!, /teste/i)
  for (let i = 0; i < 200 && admin.room && admin.room.battle.status === 'active'; i++) {
    const b = admin.room.battle
    const u = current(b)
    if (u && u.owner === admin.pid) { for (const s of planHero(b, u).steps) srv.hub.handle(admin, { t: 'act', a: s }); if (admin.room?.battle.status === 'active' && current(admin.room.battle)?.owner === admin.pid) srv.hub.handle(admin, { t: 'act', a: { type: 'end' } }) }
    await sleep(3)
  }
  assert.equal(admin.room!.battle.status, 'victory')
  const after = admin.char
  assert.equal(after.xp, before.xp, 'sem XP')
  assert.equal(after.gold, before.gold, 'sem ouro')
  assert.deepEqual(after.bag, before.bag, 'sem itens')
  assert.equal(after.level, before.level)
  assert.equal(srv.store.loadRoom(room.id), null, 'sala de teste não é salva')
  // voltar ao editor encerra a sala de teste
  srv.hub.handle(admin, { t: 'editor', op: 'endTest' })
  assert.ok(admin.village)
  assert.equal(MAPS['~teste-' + admin.pid], undefined, 'mapa de teste descartado')
  const saved = srv.store.loadCharacter(admin.pid!)!
  assert.equal(saved.xp, before.xp)
  assert.equal(saved.gold, before.gold)
  await srv.close()
})

test('publicar uma arena com luta em andamento: a luta termina no mapa antigo, a próxima usa o novo', async () => {
  const file = join(mkdtempSync(join(tmpdir(), 'mds-ed-')), 'mundo.sqlite')
  const srv = await boot(file)
  const admin = fresh(srv.hub, 'Mestra')
  makeAdmin(srv.store, admin)
  const jogador = fresh(srv.hub, 'Comum')
  srv.hub.handle(jogador, { t: 'hunt', region: 'cripta' })
  assert.equal(jogador.room?.battle.map, 'cripta')
  const d = (await api(srv.base, admin.token!, 'GET', 'maps/cripta')).json.draft as MapDoc
  const cell = (() => { for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) if (standable(MAPS.cripta, x, y) && !jogador.room!.battle.units.some((u) => u.x === x && u.y === y) && !d.enemyZone.some((c) => c[0] === x && c[1] === y) && !d.allies.some((c) => c[0] === x && c[1] === y) && !(d.hero[0] === x && d.hero[1] === y)) return [x, y]; throw new Error('sem casa') })()
  d.objects.push({ id: 'pedra', kind: 'tree', x: cell[0], y: cell[1], layer: 'decoracoes', collision: true })
  assert.equal((await api(srv.base, admin.token!, 'PUT', 'maps/cripta/draft', { doc: d })).status, 200)
  const pub = await api(srv.base, admin.token!, 'POST', 'maps/cripta/publish')
  assert.equal(pub.json.pinned, 1)
  const key = jogador.room!.battle.map!
  assert.ok(key.startsWith('cripta~'), 'a luta foi para a cópia do mapa antigo')
  assert.ok(standable(MAPS[key], cell[0], cell[1]), 'na luta em andamento o terreno não mudou')
  assert.ok(!standable(MAPS.cripta, cell[0], cell[1]), 'o mapa publicado já vale para as próximas')
  assert.ok(jogador.msgs.some((m) => m.t === 'mapKey' && m.key === key), 'o cliente recebe o mapa antigo para continuar desenhando')
  // a próxima caçada usa o mapa novo e a cópia é descartada
  srv.hub.handle(jogador, { t: 'retreat' })
  srv.hub.handle(jogador, { t: 'leave' })
  srv.hub.handle(jogador, { t: 'hunt', region: 'cripta' })
  assert.equal(jogador.room?.battle.map, 'cripta')
  assert.equal(MAPS[key], undefined)
  await srv.close()
})
