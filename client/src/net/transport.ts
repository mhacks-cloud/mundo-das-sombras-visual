// Conexão com o servidor (WebSocket) ou, sem servidor, o mesmo motor rodando no navegador.
import { Hub, type ClientMsg, type Conn } from '../../../shared/hub.ts'
import { LocalStore } from './localStore.ts'

export type ServerMsg = { t: string; [k: string]: any }
export interface Transport {
  mode: 'online' | 'offline'
  send(m: ClientMsg): void
  onMessage: (m: ServerMsg) => void
  onStatus: (s: 'connecting' | 'open' | 'closed') => void
}

declare const __OFFLINE__: boolean

export async function connect(hello: () => ClientMsg): Promise<Transport> {
  if (__OFFLINE__ || new URLSearchParams(location.search).has('offline')) return local(hello)
  try {
    return await ws(hello)
  } catch {
    return local(hello)
  }
}

function ws(hello: () => ClientMsg): Promise<Transport> {
  return new Promise((resolve, reject) => {
    const url = (location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + '/ws'
    let sock: WebSocket
    let opened = false
    let queue: ClientMsg[] = []
    let retry = 0
    const t: Transport = {
      mode: 'online',
      send(m) {
        if (sock && sock.readyState === WebSocket.OPEN) sock.send(JSON.stringify(m))
        else queue.push(m)
      },
      onMessage: () => {},
      onStatus: () => {},
    }
    const open = () => {
      t.onStatus('connecting')
      sock = new WebSocket(url)
      const fail = setTimeout(() => { if (!opened) { sock.close(); reject(new Error('sem servidor')) } }, 2500)
      sock.onopen = () => {
        clearTimeout(fail)
        retry = 0
        sock.send(JSON.stringify(hello()))
        for (const m of queue) sock.send(JSON.stringify(m))
        queue = []
        t.onStatus('open')
        if (!opened) { opened = true; resolve(t) }
      }
      sock.onmessage = (e) => t.onMessage(JSON.parse(String(e.data)))
      sock.onerror = () => { if (!opened) { clearTimeout(fail); reject(new Error('sem servidor')) } }
      sock.onclose = () => {
        if (!opened) return
        t.onStatus('closed')
        setTimeout(open, Math.min(4000, 400 * 2 ** retry++))
      }
    }
    open()
  })
}

function local(hello: () => ClientMsg): Transport {
  const hub = new Hub(new LocalStore(), { coop: false })
  const t: Transport = { mode: 'offline', send: () => {}, onMessage: () => {}, onStatus: () => {} }
  const conn: Conn = { send: (m) => { const copy = JSON.parse(JSON.stringify(m)); setTimeout(() => t.onMessage(copy), 0) } }
  hub.connect(conn)
  t.send = (m) => hub.handle(conn, JSON.parse(JSON.stringify(m)))
  setTimeout(() => { t.onStatus('open'); t.send(hello()) }, 0)
  return t
}
