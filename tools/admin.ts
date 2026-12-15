// Administradores do editor de mundo (marca gravada na conta, conferida pelo servidor em toda operação do editor).
//   node tools/admin.ts listar                    contas administradoras e seus heróis
//   node tools/admin.ts conceder <herói|conta>   dá acesso ao editor à conta dona do herói (ou à conta pelo id)
//   node tools/admin.ts revogar <herói|conta>    tira o acesso
// Banco: MDS_DB (padrão data/mundo-das-sombras-visual.sqlite). Nunca mostra tokens.
import { join, dirname, basename } from 'node:path'
import { openStore } from '../server/db.ts'
import { createWorld, manifestPaths } from '../server/world.ts'

const ROOT = join(import.meta.dirname, '..')
const file = process.env.MDS_DB ?? join(ROOT, 'data', 'mundo-das-sombras-visual.sqlite')
const store = openStore(file)
createWorld(store.db, store, { root: ROOT, assetsDir: join(dirname(file), 'editor-assets', basename(file).replace(/\.sqlite$/, '')), manifest: manifestPaths(ROOT) }) // garante a coluna admin
const db = store.db
const [cmd, ...rest] = process.argv.slice(2)
const who = rest.join(' ').trim()

const heroes = (accountId: string) => (db.prepare('SELECT c.name FROM players p JOIN characters c ON c.player_id = p.id WHERE p.account_id = ? ORDER BY c.name').all(accountId) as { name: string }[]).map((r) => r.name)
function findAccount(q: string): string | null {
  const byId = db.prepare('SELECT id FROM accounts WHERE id = ?').get(q) as { id: string } | undefined
  if (byId) return byId.id
  const list = db.prepare('SELECT DISTINCT p.account_id AS id FROM players p JOIN characters c ON c.player_id = p.id WHERE lower(c.name) = lower(?)').all(q) as { id: string }[]
  if (list.length > 1) { console.error(`Há ${list.length} contas com um herói chamado "${q}". Use o id da conta (node tools/admin.ts contas).`); process.exit(1) }
  return list[0]?.id ?? null
}

console.log('Banco:', file)
if (cmd === 'listar' || !cmd) {
  const list = db.prepare('SELECT id FROM accounts WHERE admin = 1').all() as { id: string }[]
  if (!list.length) console.log('Nenhuma conta administradora.')
  for (const a of list) console.log(`- conta ${a.id.slice(0, 8)}…  heróis: ${heroes(a.id).join(', ') || '(nenhum)'}`)
} else if (cmd === 'contas') {
  for (const a of db.prepare('SELECT id, admin FROM accounts ORDER BY created_at').all() as { id: string; admin: number }[]) console.log(`- ${a.id}${a.admin ? '  [admin]' : ''}  heróis: ${heroes(a.id).join(', ') || '(nenhum)'}`)
} else if (cmd === 'conceder' || cmd === 'revogar') {
  if (!who) { console.error('Informe o nome de um herói ou o id da conta.'); process.exit(1) }
  const id = findAccount(who)
  if (!id) { console.error(`Nenhuma conta encontrada para "${who}".`); process.exit(1) }
  db.prepare('UPDATE accounts SET admin = ? WHERE id = ?').run(cmd === 'conceder' ? 1 : 0, id)
  console.log(`${cmd === 'conceder' ? 'Acesso ao editor concedido' : 'Acesso ao editor revogado'}: conta ${id.slice(0, 8)}… (heróis: ${heroes(id).join(', ')})`)
} else {
  console.error('Comandos: listar | contas | conceder <herói|conta> | revogar <herói|conta>')
  process.exit(1)
}
