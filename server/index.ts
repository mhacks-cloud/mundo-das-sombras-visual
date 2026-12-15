// Servidor do Mundo das Sombras (visual): HTTP + WebSocket na mesma porta.
// Desenvolvimento: `npm run dev` (Vite em modo middleware). Produção: `npm run build && npm start`.
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import { readFile, stat } from 'node:fs/promises'
import { join, extname, normalize, dirname, basename } from 'node:path'
import { WebSocketServer, type WebSocket } from 'ws'
import { Hub, type Conn, type ClientMsg } from '../shared/hub.ts'
import { openStore } from './db.ts'
import { createWorld, manifestPaths } from './world.ts'

const ROOT = join(import.meta.dirname, '..')
const PROD = process.argv.includes('--prod') || process.env.NODE_ENV === 'production'
const PORT = Number(process.env.PORT ?? 5180)
const DB_FILE = process.env.MDS_DB ?? join(ROOT, 'data', 'mundo-das-sombras-visual.sqlite')

const store = openStore(DB_FILE)
// editor de mundo: mapas editáveis, assets importados e API administrativa (cada banco tem a própria pasta de arte)
const world = createWorld(store.db, store, { root: ROOT, assetsDir: join(dirname(DB_FILE), 'editor-assets', basename(DB_FILE).replace(/\.sqlite$/, '')), manifest: manifestPaths(ROOT) })
// grupo: quem não joga em MDS_TURN_LIMIT ms (padrão 90 s) passa a vez para a jogada automática
const TURN_LIMIT = Number(process.env.MDS_TURN_LIMIT ?? 90_000)
const hub = new Hub(store, { coop: true, turnLimit: TURN_LIMIT, log: (...a) => console.log('[hub]', ...a), world: world.hooks })
world.attach(hub)

const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png',
  '.json': 'application/json', '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.webp': 'image/webp',
}

async function serveStatic(req: IncomingMessage, res: ServerResponse) {
  const dist = join(ROOT, 'dist')
  const url = new URL(req.url ?? '/', 'http://x')
  let file = normalize(join(dist, decodeURIComponent(url.pathname)))
  if (!file.startsWith(dist)) { res.writeHead(403).end(); return }
  try {
    if ((await stat(file)).isDirectory()) file = join(file, 'index.html')
  } catch {
    file = join(dist, 'index.html')
  }
  try {
    const body = await readFile(file)
    res.writeHead(200, { 'content-type': MIME[extname(file)] ?? 'application/octet-stream' }).end(body)
  } catch {
    res.writeHead(404).end('not found')
  }
}

const server = createServer()
let viteHandler: ((req: IncomingMessage, res: ServerResponse) => void) | null = null

if (!PROD) {
  const { createServer: createVite } = await import('vite')
  const vite = await createVite({ root: join(ROOT, 'client'), configFile: join(ROOT, 'vite.config.ts'), server: { middlewareMode: true, hmr: { server } }, appType: 'spa' })
  viteHandler = (req, res) => vite.middlewares(req, res)
}

server.on('request', (req, res) => {
  if (req.url === '/healthz') { res.writeHead(200).end('ok'); return }
  void world.handle(req, res).then((done) => {
    if (done) return
    if (viteHandler) viteHandler(req, res)
    else void serveStatic(req, res)
  })
})

const wss = new WebSocketServer({ noServer: true, maxPayload: 16 * 1024 })
server.on('upgrade', (req, socket, head) => {
  if (!req.url?.startsWith('/ws')) return // o HMR do Vite cuida das outras rotas
  wss.handleUpgrade(req, socket, head, (ws) => wss.emit('connection', ws, req))
})

wss.on('connection', (ws: WebSocket) => {
  const conn: Conn = { send: (m) => { if (ws.readyState === ws.OPEN) ws.send(JSON.stringify(m)) } }
  hub.connect(conn)
  let alive = true
  ws.on('pong', () => { alive = true })
  const ping = setInterval(() => { if (!alive) ws.terminate(); alive = false; ws.ping() }, 20000)
  ws.on('message', (data) => {
    let msg: ClientMsg
    try { msg = JSON.parse(String(data)) } catch { return }
    if (!msg || typeof msg !== 'object' || typeof (msg as { t?: unknown }).t !== 'string') return
    hub.handle(conn, msg)
  })
  ws.on('close', () => { clearInterval(ping); hub.disconnect(conn) })
})

server.listen(PORT, () => {
  console.log(`Mundo das Sombras (visual) em http://localhost:${PORT}  [${PROD ? 'produção' : 'desenvolvimento'}]  banco: ${DB_FILE}`)
})
