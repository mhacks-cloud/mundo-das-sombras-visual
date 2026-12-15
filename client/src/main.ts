import './styles.css'
import { Scene, type Actor } from './game/scene.ts'
import { connect, type Transport, type ServerMsg } from './net/transport.ts'
import {
  SPELLS, ITEMS, REGIONS, REGION_ORDER, ENEMIES, CLASSES, CLASS_ORDER, LOOKS, SLOTS, SLOT_NAMES, SHOP_ITEMS, PREPARED_SLOTS,
  xpToNext, effectiveStats, statsWith, regionDrops, patrolKey, regionName, sellPrice, spriteOf, portraitOf as portraitName,
  LIA_PRICE, liaStats, ATTRS, ATTR_INFO, attrPointsAt, talentPointsAt, TALENTS, TALENT_TIERS, TALENT_BY_ID, RECIPES, sourcesOf,
  firstClearItems, firstClearLearn, PISTA_REGIONS, canEquip, levelsLabel, regionGroup, unlocksOf,
  sanitizeTactics, bestiaryGroups, MODE_NAMES, TARGET_NAMES, BESTIARY_STEPS, ELEMENT_NAMES, type Tactics, type IdleMode,
  type Character, type SpellId, type RegionId, type Slot, type Look, type Classe, type Tutorial, type Attrs, type Stats,
} from '../../shared/data.ts'
import { MAX_PARTY, type RoomState, type ChatMsg, type Reward, type PatrolSummary, type ClientMsg, type HeroCard, type Party } from '../../shared/hub.ts'
import {
  current, reachable, pathTo, evaluate, rangeCells, areaCells, unitAt, key, dist, foesOf, previewDamage, guarded, encounterFor,
  spellRange, spellCost, healOf, shieldOf, tauntTurns, sealAt, canUse, liaUnit,
  type Battle, type Unit, type XY, type Ev,
} from '../../shared/rules.ts'
import { N } from '../../shared/layout.ts'
import { ZONES, ROLES } from '../../shared/catalog.ts'
import { MAPS, NPCS, VILA_SPAWN, standable, type Npc, type Portal, type MapId } from '../../shared/maps.ts'
import { applyDoc, dropDoc, compile, type MapDoc } from '../../shared/mapdoc.ts'
import type { CustomAsset } from './game/scene.ts'

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T
const ASSET = import.meta.env.BASE_URL + 'assets/'
// caminho de qualquer recurso pelo manifesto central (as pastas por categoria ficam só no manifesto)
// tema de interface por imagem: só quando alguém com licença coloca as peças em assets/ui/tema (ver o README de lá)
function loadUiTheme() {
  fetch(ASSET + 'ui/tema/tema.json').then((r) => (r.ok ? r.json() : null)).then((t) => {
    if (!t?.painel) return
    const root = document.body.style
    const set = (k: string, v: { arquivo: string; corte: number; borda: number }) => {
      root.setProperty(`--tema-${k}`, `url("${ASSET}ui/tema/${v.arquivo}")`)
      root.setProperty(`--tema-${k}-corte`, String(v.corte))
      root.setProperty(`--tema-${k}-borda`, (v.borda * (t.escala ?? 2)) + 'px')
    }
    set('painel', t.painel)
    if (t.botao) set('botao', t.botao)
    document.body.classList.add('tema-imagem')
  }).catch(() => {})
}
const art = (name: string) => ASSET + (scene.meta[name]?.file ?? name + '.png')
const params = new URLSearchParams(location.search)
const profile = params.get('perfil') ?? ''
const TOKEN_KEY = 'mds:token' + (profile ? ':' + profile : '')
let inviteCode = params.get('sala')
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!)
const store = {
  get(k: string) { try { return localStorage.getItem(k) } catch { return null } },
  set(k: string, v: string) { try { localStorage.setItem(k, v) } catch { /* sem armazenamento */ } },
}

type Panel = null | 'sheet' | 'chat' | 'result' | 'patrol' | 'name' | 'shop' | 'hunts' | 'talk' | 'company' | 'craft'
interface Sel { spell: SpellId | null; item: string | null; target: XY | null; showRange: boolean; move: { x: number; y: number; path: XY[] } | null; markMode: boolean }
const st = {
  mode: 'boot' as 'boot' | 'select' | 'village' | 'battle',
  heroes: [] as HeroCard[],
  heroId: '',
  card: '', // personagem destacado na seleção
  creating: false,
  newLook: 'violeta' as Look,
  newClass: 'mago' as Classe,
  room: null as RoomState | null,
  me: '',
  char: null as Character | null,
  coop: false,
  turnLimit: 0, // grupo: segundos por turno antes da jogada automática
  sel: { spell: 'tempestade', item: null, target: null, showRange: false, move: null, markMode: false } as Sel,
  turnKey: '',
  dismissed: '',
  panel: null as Panel,
  tab: 'ficha' as 'ficha' | 'mochila' | 'grimorio' | 'pontos' | 'tatica' | 'bestiario',
  beastSel: null as string | null,
  attrDraft: null as Attrs | null, // pontos ainda não confirmados
  talentDraft: null as string[] | null,
  hireAsk: false,
  craftSel: '' as string,
  crafted: '' as string,
  ivoIntro: false, // peça recém-feita na oficina (comparação Equipar/Guardar)
  kept: new Set<string>(), // comparações que o jogador fechou com “Guardar”
  chapterHidden: '' as string,
  classTipShown: '' as string,
  bagSel: null as string | null,
  slotSel: null as Slot | null,
  shopTab: 'buy' as 'buy' | 'sell',
  qty: {} as Record<string, number>,
  hunt: null as RegionId | null,
  dropOpen: '' as string,
  chatSeen: 0,
  askedName: false,
  reselect: false,
  patrolShown: null as PatrolSummary | null,
}
// map: mapa de andar atual (a vila ou um mapa criado no editor); npcPos: onde cada NPC está (os de patrulha andam)
const vil = { pos: [VILA_SPAWN[0], VILA_SPAWN[1]] as XY, hero: null as Actor | null, token: 0, walking: false, queued: null as XY | null, map: 'vila' as MapId, npcPos: new Map<string, XY>(), patrolIdx: new Map<string, number>() }
// editor de mundo: administrador, assets importados e teste de mapa (sem recompensas)
const world = { admin: false, assets: [] as CustomAsset[], testing: null as null | { kind: 'arena' | 'explore'; map: string }, editorOpen: false }

const scene = new Scene()
let net: Transport
let chain = Promise.resolve()
let backlog = 0

// ------------------------------------------------------------------ início
async function main() {
  await scene.init($('board'))
  loadUiTheme()
  scene.onTap = (c) => (st.mode === 'village' ? villageTap(c) : onTap(c))
  scene.onLongPress = (c) => { if (st.mode === 'battle' && st.room?.kind === 'coop') { send({ t: 'mark', x: c[0], y: c[1] }); toast('Casa marcada para o parceiro') } }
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
  window.addEventListener('resize', () => { scene.layout(); positionTip(); sidePanel() })
  document.addEventListener('keydown', onKey)
}

function send(m: ClientMsg) { net?.send(m) }

function onMessage(m: ServerMsg) {
  if (m.t === 'welcome') {
    store.set(TOKEN_KEY, m.token)
    st.heroes = m.heroes
    st.coop = m.coop
    st.turnLimit = m.turnLimit ?? 0
    // editor de mundo: mapas publicados pelo editor, assets importados e se esta conta administra (servidor antigo não manda nada disso)
    world.admin = !!m.admin
    world.testing = null
    void applyWorld(m.maps ?? [], m.assets ?? [])
    renderAdmin()
    // reconexão: volta direto para o herói que estava em jogo
    if (st.heroId && st.heroes.some((h) => h.id === st.heroId)) { st.reselect = true; send({ t: 'select', hero: st.heroId }) }
    else showSelect()
  } else if (m.t === 'heroes') {
    st.heroes = m.heroes
    // herói recém-criado: o servidor já manda a ficha e a vila em seguida (“Começar aventura”)
    if (m.created) { st.card = m.created; st.heroId = m.created; st.creating = false; return }
    showSelect()
  } else if (m.t === 'char') {
    if (m.hero) { st.heroId = m.hero; st.me = m.hero }
    const prevStep = st.char?.chapter?.step
    st.char = m.character
    st.attrDraft = null
    st.talentDraft = null
    const step = st.char?.chapter?.step
    if (st.mode === 'village' && step !== prevStep) { villageBeacon(); scene.setBellFixed(step === 'fim') }
    renderCard()
    renderTutorial()
    if (st.mode === 'battle') render()
    if (st.panel === 'sheet') openSheet(st.tab)
    if (st.panel === 'shop') openShop()
    if (st.panel === 'craft') openWorkshop()
    if (st.panel === 'company') openCompany()
    if (st.panel === 'hunts') openHunts()
    if (st.panel === 'result' && st.room?.result) openResult(st.room.result, st.room.region)
  } else if (m.t === 'village') {
    enterVillage(m.at, m.patrol)
  } else if (m.t === 'room') {
    if (st.mode !== 'battle') enterBattle()
    enqueue(m.room, m.events ?? [])
  } else if (m.t === 'trade') {
    const it = ITEMS[m.item]
    toast(m.op === 'buy' ? `Comprou ${it.name}${m.qty > 1 ? ' ×' + m.qty : ''} · saldo ${m.gold} de ouro` : `Vendeu ${it.name}${m.qty > 1 ? ' ×' + m.qty : ''} · saldo ${m.gold} de ouro`)
    st.qty[m.item] = 1
  } else if (m.t === 'report') {
    if (m.patrol) openPatrolSummary(m.patrol)
    else if (m.result) openResult(m.result, m.region)
    else toast('Nenhuma caçada registrada ainda.')
  } else if (m.t === 'hired') {
    st.hireAsk = false
    setParty('lia')
    toast(`Lia contratada. Ela vai junto nas caçadas que você escolher.`)
    if (st.panel === 'company') openCompany()
    else if (st.panel === 'talk') interact({ kind: 'npc', npc: npcById('lia')! })
  } else if (m.t === 'crafted') {
    st.crafted = m.item
    st.kept.delete(m.item)
    toast(`${ITEMS[m.item].name} pronta na oficina`)
    openWorkshop()
  } else if (m.t === 'maps') {
    void applyWorld(m.docs ?? [], m.assets ?? [])
  } else if (m.t === 'assets') {
    void applyWorld([], m.assets ?? [])
  } else if (m.t === 'mapDropped') {
    dropDoc(m.id)
    if (st.mode === 'village' && vil.map === m.id && !world.editorOpen) travel('vila', 'spawn')
  } else if (m.t === 'testMap' || m.t === 'mapKey') {
    // mapa com chave própria: rascunho em teste de arena, ou o mapa antigo de uma luta que estava em andamento quando ele foi republicado
    const def = compile(m.doc as MapDoc)
    def.id = m.key
    MAPS[m.key] = def
  } else if (m.t === 'testing') {
    renderTestBar()
  } else if (m.t === 'error') {
    toast(m.msg, true)
  } else if (m.t === 'notice') {
    toast(m.msg)
  }
}

// ------------------------------------------------------------------ seleção de personagem
const portraitOf = (classe: Classe | undefined, look: Look | undefined) => art(portraitName(classe, look))
const heroSprite = (c: { classe?: Classe; look?: Look } | null | undefined) => spriteOf(c?.classe, c?.look)
// companhia preferida de cada herói (solo ou Lia), guardada no aparelho
const partyKey = () => 'mds:party:' + (st.heroId || 'x')
function partyPref(): Party {
  const c = st.char
  if (!c || c.tutorial || !c.hired?.includes('lia')) return 'solo'
  return store.get(partyKey()) === 'lia' ? 'lia' : 'solo'
}
function setParty(p: Party) { store.set(partyKey(), p) }
function showSelect() {
  st.mode = 'select'
  document.body.className = 'mode-select'
  closePanel(false)
  if (!st.heroes.some((h) => h.id === st.card)) st.card = st.heroes.find((h) => h.battle)?.id ?? st.heroes[0]?.id ?? ''
  const empty = !st.heroes.length
  if (empty) st.creating = true
  renderTutorial()
  const el = $('select')
  el.hidden = false
  const list = st.heroes.map((h) => `
    <button class="hero-card ${h.id === st.card && !st.creating ? 'on' : ''}" data-hero="${h.id}">
      <img alt="" src="${portraitOf(h.classe, h.look)}"><span class="grow"><b>${esc(h.name)}</b><small>${CLASSES[h.classe]?.name ?? h.classe} · Nível ${h.level}</small>
      ${h.battle ? `<em class="live">${h.battle.patrol ? 'patrulhando' : 'em batalha'} · ${esc(REGIONS[h.battle.region]?.name ?? '')}</em>` : ''}</span>
    </button>`).join('')
  let detail = ''
  if (st.creating) {
    detail = `<div class="pv create"><h2>${empty ? 'Seu primeiro herói' : 'Novo personagem'}</h2>
      ${empty ? '<p>A Vila do Sino precisa de alguém para descer à Cripta. Dê um nome ao seu herói.</p>' : ''}
      <label>Nome<input id="newName" maxlength="16" placeholder="Nome do herói" autocomplete="off"></label>
      <h3>Classe</h3>
      <div class="classes">${CLASS_ORDER.map((id) => { const d = CLASSES[id], bs = SPELLS[d.basic]; return `<button class="row class-pick ${st.newClass === id ? 'on' : ''}" data-cls="${id}" aria-pressed="${st.newClass === id}"><span class="class-art" data-sprite="${spriteOf(id, st.newLook)}"></span><div class="grow"><b>${d.name} <span class="tag">${esc(d.role)}</span></b><small>${esc(d.pitch)}</small><small class="basic">${icon(bs.icon)} Ação básica: <b>${esc(bs.name)}</b> · ${esc(bs.verb)}</small></div></button>` }).join('')}</div>
      ${classStart(st.newClass)}
      <h3>Aparência</h3><div class="looks">${(Object.keys(LOOKS) as Look[]).map((l) => `<button class="look ${st.newLook === l ? 'on' : ''}" data-look="${l}"><span data-sprite="${spriteOf(st.newClass, l)}"></span><small>${esc(scene.meta[spriteOf(st.newClass, 'violeta')]?.looks?.[l] ?? LOOKS[l].name)}</small></button>`).join('')}</div>
      <div class="btns">${empty ? '' : '<button class="btn alt" data-sel="cancel">Voltar</button>'}<button class="btn big" data-sel="create">Começar aventura</button></div></div>`
  } else {
    const h = st.heroes.find((x) => x.id === st.card)
    if (h) detail = `<div class="pv"><div class="pv-art"><span data-sprite="${heroSprite(h)}" data-scale="4"></span></div>
      <h2>${esc(h.name)}</h2><p>${CLASSES[h.classe]?.name ?? h.classe} · Nível ${h.level} · ${h.gold} de ouro</p>
      ${h.battle ? `<p class="live">${h.battle.patrol ? 'Patrulha em andamento' : 'Batalha em andamento'} em ${esc(REGIONS[h.battle.region]?.name ?? '')}.</p>` : `<p>${h.tutorial ? 'Aventura começando: ' + esc(TUTORIAL_GOAL[h.tutorial]) + '.' : 'Está na Vila do Sino.'}</p>`}
      ${inviteCode ? `<p class="live">Convite para a sala ${esc(inviteCode)}: este herói entra com a própria ficha.</p>` : ''}
      <div class="btns"><button class="btn big" data-sel="enter">${inviteCode ? 'Entrar na sala' : h.battle ? 'Retomar batalha' : h.tutorial ? 'Retomar aventura' : 'Entrar no mundo'}</button></div></div>`
  }
  el.innerHTML = `<div class="sel-wrap${empty ? ' first' : ''}"><header class="sel-hdr"><div class="kicker"><span>MUNDO DAS SOMBRAS</span><i class="rule"></i></div><h1>${empty ? 'Criar personagem' : 'Seus personagens'}</h1></header>
    <div class="sel-body"><div class="hero-list"${empty ? ' hidden' : ''}>${list}<button class="hero-card new ${st.creating ? 'on' : ''}" data-sel="new"><span class="plus">+</span><span class="grow"><b>Criar personagem</b><small>Novo herói nesta conta</small></span></button></div>${detail}</div></div>`
  for (const s of el.querySelectorAll<HTMLElement>('[data-sprite]')) s.appendChild(scene.still(s.dataset.sprite!, 'idle0', Number(s.dataset.scale ?? 2)))
  ;($('newName') as HTMLInputElement | null)?.focus()
}
function bindSelect() {
  $('select').addEventListener('click', (e) => {
    const t = e.target as HTMLElement
    const hero = t.closest<HTMLElement>('[data-hero]')
    if (hero) { st.card = hero.dataset.hero!; st.creating = false; return showSelect() }
    const look = t.closest<HTMLElement>('[data-look]')
    if (look) { st.newLook = look.dataset.look as Look; const n = ($('newName') as HTMLInputElement).value; showSelect(); ($('newName') as HTMLInputElement).value = n; return }
    const cls = t.closest<HTMLElement>('[data-cls]')
    if (cls) { st.newClass = cls.dataset.cls as Classe; const n = ($('newName') as HTMLInputElement).value; const sc = $('select').querySelector('.sel-body')?.scrollTop ?? 0; showSelect(); ($('newName') as HTMLInputElement).value = n; const b = $('select').querySelector('.sel-body'); if (b) b.scrollTop = sc; return }
    const a = t.closest<HTMLElement>('[data-sel]')?.dataset.sel
    if (a === 'new') { st.creating = true; return showSelect() }
    if (a === 'cancel') { st.creating = false; return showSelect() }
    if (a === 'create') return createHero()
    if (a === 'enter' && st.card) {
      st.heroId = st.card
      send({ t: 'select', hero: st.card, room: inviteCode ?? undefined })
      if (inviteCode) { inviteCode = null; const u = new URL(location.href); u.searchParams.delete('sala'); history.replaceState(null, '', u) }
    }
  })
  $('select').addEventListener('keydown', (e) => { if (e.key === 'Enter' && (e.target as HTMLElement).id === 'newName') createHero() })
}
function createHero() {
  const name = ($('newName') as HTMLInputElement).value.trim()
  if (name.length < 2) return toast('Escolha um nome com pelo menos 2 letras', true)
  send({ t: 'create', name, classe: st.newClass, look: st.newLook })
}
// equipamento e habilidades iniciais da classe escolhida
function classStart(id: Classe) {
  const d = CLASSES[id]
  const gear = [d.equipment.arma, d.equipment.armadura].map((it) => `<span class="chip">${icon('item_' + it)} ${esc(ITEMS[it].name)} <em>${esc(ITEMS[it].desc)}</em></span>`).join('')
  const sk = [d.basic, ...d.start].map((sp) => `<span class="chip">${icon(SPELLS[sp].icon)} <b>${esc(SPELLS[sp].verb)}</b> ${esc(SPELLS[sp].name)}</span>`).join('')
  return `<div class="class-start"><small>Começa no nível 1 com</small><div class="chips">${gear}<span class="chip">${icon('item_pocao_vida')} 2 Poções de Vida</span><span class="chip">${icon('item_ouro')} 60 de ouro</span></div>
    <small>Habilidades · recurso: ${esc(d.res)}</small><div class="chips">${sk}</div><small class="muted">Patrulha: ${esc(d.patrol)}</small></div>`
}

// ------------------------------------------------------------------ tutorial (etapa salva por personagem no servidor)
type Step = NonNullable<Tutorial>
// dica de combate considerando o talento escolhido (a área muda no tabuleiro)
function classTip(cls: Classe): string {
  if (cls === 'mago' && st.char?.talents?.includes('mago_tempestade_ampla')) return 'Mago: com Tempestade Ampla a área é um quadrado de 9 casas. Mire entre dois inimigos.'
  return CLASS_TIP[cls].tip
}
// dicas da primeira caça (sempre solo) e dica de combate de cada classe
const CLASS_TIP: Record<Classe, { cast: string; move: string; tip: string }> = {
  mago: {
    cast: 'Toque no esqueleto para escolher o alvo e depois em Conjurar.',
    move: 'Os esqueletos ainda estão longe. Toque numa casa para andar e confirme em Mover. Deixe a água entre vocês.',
    tip: 'Mago: a Tempestade cobre uma cruz de casas. Espere dois inimigos juntos e acerte os dois.',
  },
  paladino: {
    cast: 'Toque no esqueleto ao seu lado e em Atacar. Cercado? Proteger ergue o escudo.',
    move: 'Avance pela ponte: toque numa casa e confirme em Mover. Na ponte só passa um de cada vez.',
    tip: 'Cavaleiro: Provocar prende em você quem está a até 2 casas. Chefe preparando golpe resiste.',
  },
  arqueiro: {
    cast: 'Toque no esqueleto e em Disparar. A flecha precisa de linha de visão.',
    move: 'Mantenha distância: fique deste lado da água e atire quando eles entrarem na ponte.',
    tip: 'Arqueiro: o Tiro Perfurante mostra a linha até o primeiro pilar. Passo Ágil não gasta a ação.',
  },
  clerigo: {
    cast: 'Toque no esqueleto e em Atacar: o Raio de Luz alcança 3 casas. Ferido? Use Curar.',
    move: 'Consagre o Selo onde vai lutar e deixe os esqueletos virem até você.',
    tip: 'Healer: dentro do Selo vocês sofrem 30% menos dano e o Raio de Luz fica mais forte.',
  },
  assassino: {
    cast: 'Toque no esqueleto ao seu lado e em Apunhalar. Longe? Passo Sombrio leva você até as costas dele sem gastar a ação.',
    move: 'Você anda 4 casas. Marque um esqueleto com a Marca Sombria: a próxima Punhalada nele é crítica.',
    tip: 'Assassino: Punhalada é crítica em alvo marcado ou com um aliado seu do outro lado. Passo Sombrio dá Evasão.',
  },
  necromante: {
    cast: 'Toque no esqueleto e em Drenar: o Toque Espectral alcança 3 casas e devolve parte do dano como vida.',
    move: 'Erga o Servo de Ossos numa casa perto da ponte: ele segura os esqueletos enquanto você drena de longe.',
    tip: 'Necromante: um servo por vez. A Maldição faz os inimigos na cruz sofrerem 25% a mais por 2 turnos.',
  },
}
const TUTORIAL_GOAL: Record<Step, string> = { portao: 'vá até o portão de caçadas', caca: 'vença a primeira caça na Cripta do Sino', odete: 'visite a Banca da Odete' }
const tut = { battleTipDone: false, battleId: '', shopIntro: false }
const npcActors = new Map<string, Actor>()
const tutStep = (): Tutorial => st.char?.tutorial ?? null

function liaLine(step: Step) {
  const name = st.char?.name ?? 'herói'
  if (step === 'portao') return `Chegou em boa hora, ${name}. Tem esqueletos rondando a ponte da Cripta. Vem comigo até o portão.`
  if (step === 'caca') return 'No portão você escolhe a caçada. Comece pela Cripta do Sino: toque no portão ou em Caçadas.'
  return 'Boa! A banca de toldo listrado é da Odete. Ela compra o que você encontrou e vende suprimentos para a próxima saída.'
}

// dica de combate conforme a classe e a posição do herói; some assim que ele ataca
function battleTip(): { text: string; cast: boolean } | null {
  const b = battle(), me = mine()
  if (!b || !me || b.status !== 'active' || tut.battleTipDone || !isMyTurn()) return null
  const tips = CLASS_TIP[st.char?.classe ?? 'mago']
  if (st.sel.move) return { text: 'Toque de novo na casa marcada, ou em Mover, para andar até lá.', cast: false }
  const aimed = !!st.sel.spell && SPELLS[st.sel.spell].effect !== 'seal' && !!st.sel.target && evaluate(b, me, st.sel.spell, st.sel.target[0], st.sel.target[1]).ok
  const canHit = [...me.spells, me.basic].some((sp) => foesOf(b, me).some((f) => SPELLS[sp].target === 'enemy' && evaluate(b, me, sp, f.x, f.y).ok))
  if (aimed || canHit) return { text: tips.cast, cast: aimed }
  if (!b.moved) return { text: tips.move, cast: false }
  return { text: 'Nenhum esqueleto ao alcance agora. Toque em “passar turno” e deixe que venham até você.', cast: false }
}

// capítulo “O sino que toca sozinho”: objetivo da vez e quem fala
function chapterCoach(): { goal: string; text: string; art: string } | null {
  const cp = st.char?.chapter
  if (!cp || st.char?.tutorial || cp.step === 'fim') return null
  const key = cp.step + ':' + cp.pistas.length
  if (st.chapterHidden === key) return null
  if (cp.step === 'sino') return { goal: 'Capítulo · fale com a Lia na praça', text: 'O sino da praça tocou sozinho, sem ninguém por perto. A Lia está olhando para ele.', art: 'warrior' }
  if (cp.step === 'oficina') return { goal: 'Capítulo · leve a marca ao Ivo, na oficina', text: 'Lia: “Essa marca no bronze é a mesma do sino da Cripta. O Ivo, da oficina, sabe ler isso.”', art: 'warrior' }
  if (cp.step === 'pistas') return { goal: `Capítulo · pistas da marca ${cp.pistas.length}/4`, text: PISTA_REGIONS.map((r) => (cp.pistas.includes(r) ? '✓ ' : '· ') + REGIONS[r].name).join('   '), art: 'smith' }
  return { goal: 'Capítulo · a Fundição do Sino Partido foi revelada', text: 'Ivo: “A marca vem da Fundição. Lá os pisos acendem antes de descarregar: saia das casas listradas ou puxe uma alavanca.”', art: 'smith' }
}
function renderTutorial() {
  const step = st.mode === 'select' ? null : tutStep()
  let goal = '', text = '', pulse = false, art = ''
  if (step && st.mode === 'village') {
    goal = 'Objetivo: ' + (step === 'caca' ? 'abra as Caçadas no portão' : TUTORIAL_GOAL[step])
    text = liaLine(step)
  } else if (!step && st.mode === 'village') {
    const cc = chapterCoach()
    if (cc) { goal = cc.goal; text = cc.text; art = cc.art }
  } else if (step === 'caca' && st.mode === 'battle' && st.room?.kind === 'solo' && st.room.region === 'cripta') {
    const b = battle()
    if (b && b.id !== tut.battleId) { tut.battleId = b.id; tut.battleTipDone = false }
    const tip = battleTip()
    if (tip) { goal = 'Primeira caça'; text = tip.text; pulse = tip.cast }
  }
  $('coach').hidden = !text
  $('chat').hidden = !!text
  $('coachSkip').textContent = step ? 'Pular tutorial' : 'Ocultar'
  if (text) {
    $('coachGoal').textContent = goal
    $('coachText').textContent = text
    art ||= st.mode === 'village' ? 'warrior' : heroSprite(st.char)
    const box = $('coachArt')
    if (box.dataset.sprite !== art) { box.dataset.sprite = art; box.replaceChildren(scene.still(art, 'idle0', 1)) }
  }
  $('confirm').classList.toggle('pulse', pulse)
  $('vhunt').classList.toggle('pulse', st.mode === 'village' && (step === 'portao' || step === 'caca'))
  $('vshop').classList.toggle('pulse', st.mode === 'village' && step === 'odete')
  if (st.mode === 'village') villageBeacon()
}

function villageBeacon() {
  const step = tutStep()
  const cp = !step ? st.char?.chapter?.step : null
  const odete = npcById('mercador'), lia = npcById('lia'), ivo = npcById('ivo'), gate = gateCells()
  if (vil.map !== 'vila') scene.setBeacon([])
  else if ((step === 'portao' || step === 'caca') && gate.length) scene.setBeacon(gate, [gate.reduce((a, c) => a + c[0], 0) / gate.length, gate.reduce((a, c) => a + c[1], 0) / gate.length])
  else if (step === 'odete' && odete) scene.setBeacon([odete.stand, [odete.x, odete.y + 1]], [odete.x, odete.y]) // seta dourada sobre a Odete
  else if (cp === 'sino' && lia) scene.setBeacon([lia.stand], [lia.x, lia.y]) // a Lia, ao lado do sino
  else if (cp === 'oficina' && ivo) scene.setBeacon([ivo.stand], [ivo.x, ivo.y]) // o Ivo, na forja
  else scene.setBeacon([])
  // durante o tutorial só o destino da vez fica marcado; depois, os NPCs de serviço voltam a ter a seta
  for (const [id, a] of npcActors) if (a.marker) a.marker.visible = !step && !(cp === 'sino' && id === 'lia') && !(cp === 'oficina' && id === 'ivo')
}

// ------------------------------------------------------------------ vila (e os mapas de andar criados no editor de mundo)
const vmap = () => MAPS[vil.map] ?? MAPS.vila
const npcsHere = (): Npc[] => vmap().npcs ?? []
const spotsHere = () => vmap().spots ?? []
const portalsHere = (): Portal[] => vmap().portals ?? []
const npcById = (id: string) => (MAPS.vila.npcs ?? NPCS).find((n) => n.id === id)
const roleOf = (n: Npc) => n.role ?? (['mercador', 'batedora', 'lia', 'ivo'].includes(n.id) ? n.id : 'conversa')
const gateCells = (): XY[] => portalsHere().find((p) => p.to === 'cacadas')?.cells ?? []
const npcXY = (n: Npc): XY => vil.npcPos.get(n.id) ?? [n.x, n.y]
const patrols = (n: Npc) => !!n.patrol?.length && roleOf(n) === 'conversa'
function enterVillage(at: 'spawn' | 'gate', patrol: PatrolSummary | null) {
  // fim de um teste de arena no editor: volta ao editor, não à vila
  if (world.testing?.kind === 'arena') { const back = world.testing.map; st.mode = 'village'; st.room = null; document.body.className = 'mode-village'; world.testing = null; return void openEditor(back) }
  const keepPos = st.reselect && st.mode === 'village'
  st.reselect = false
  if (!keepPos && !world.testing) vil.map = 'vila'
  showExplore(keepPos ? null : at === 'gate' ? 'retorno' : 'spawn', at === 'spawn' && !!st.char?.tutorial)
  if (patrol) { st.patrolShown = patrol; openPatrolSummary(patrol) }
  // capítulo: o sino da praça toca sozinho depois da primeira caça
  if (vil.map === 'vila' && st.char?.chapter?.step === 'sino' && !st.char.tutorial) { setTimeout(() => scene.ringVillageBell(0.3), 400); setTimeout(() => toast('O sino da praça tocou sozinho…'), 600) }
  if (vil.map === 'vila' && st.char?.chapter?.step === 'fim') scene.ringVillageBell(0.08)
}
// monta o mapa de andar atual: NPCs, herói na entrada pedida (ou onde estava)
function showExplore(entry: string | null, faceLeft = false) {
  st.mode = 'village'
  st.room = null
  document.body.className = 'mode-village'
  $('select').hidden = true
  if (st.panel !== 'sheet' && st.panel !== 'shop' && st.panel !== 'hunts') closePanel(false)
  scene.setHighlights({})
  hideTip()
  scene.setBellFixed(st.char?.chapter?.step === 'fim')
  scene.setMap(vil.map, true)
  scene.clearUnits()
  npcActors.clear()
  vil.npcPos.clear()
  vil.patrolIdx.clear()
  for (const n of npcsHere()) {
    npcActors.set(n.id, scene.actor(n.sprite, n.x, n.y, { marker: roleOf(n) !== 'conversa', facing: n.facing }))
    vil.npcPos.set(n.id, [n.x, n.y])
  }
  if (entry) {
    const m = vmap()
    const e = m.entries?.find((x) => x.id === entry) ?? m.entries?.[0]
    if (e) vil.pos = [e.x, e.y]
  }
  vil.hero = scene.actor(heroSprite(st.char), vil.pos[0], vil.pos[1], { base: true, facing: faceLeft ? -1 : 1 })
  vil.walking = false
  vil.token++
  $('title').textContent = vmap().name ?? 'Vila do Sino'
  $('title').classList.remove('long')
  const gc = document.getElementById('goal')
  if (gc) gc.hidden = true
  const badge = $('turn')
  badge.textContent = world.testing ? 'TESTE' : vil.map === 'vila' ? 'VILA' : 'MAPA'
  badge.className = 'badge village'
  $('pill').hidden = true
  $('retreat').hidden = true
  renderCard()
  villageHint()
  renderTutorial()
  renderTestBar()
}
// portal para outro mapa de andar
function travel(map: string, entry?: string) {
  if (!MAPS[map]) { toast('Esse caminho ainda não leva a lugar nenhum', true); return }
  vil.map = map
  showExplore(entry ?? MAPS[map].entries?.[0]?.id ?? null)
  toast(MAPS[map].name ?? map)
}
const npcAt = (x: number, y: number) => npcsHere().find((n) => { const [nx, ny] = npcXY(n); return nx === x && ny === y })
const npcTap = (x: number, y: number) => npcAt(x, y) ?? npcsHere().find((n) => !patrols(n) && n.tap?.some(([tx, ty]) => tx === x && ty === y))
const walkable = (x: number, y: number) => standable(vmap(), x, y) && !npcAt(x, y)
function villagePath(from: XY, goals: XY[], ok: (x: number, y: number) => boolean = walkable): XY[] | null {
  const want = new Set(goals.map(([x, y]) => key(x, y)))
  if (want.has(key(from[0], from[1]))) return []
  const prev = new Map<string, string | null>([[key(from[0], from[1]), null]])
  const q: XY[] = [from]
  while (q.length) {
    const [x, y] = q.shift()!
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = x + dx, ny = y + dy, k = key(nx, ny)
      if (prev.has(k) || !ok(nx, ny)) continue
      prev.set(k, key(x, y))
      if (want.has(k)) {
        const out: XY[] = []
        let c: string | null = k
        while (c && c !== key(from[0], from[1])) { const [cx, cy] = c.split(',').map(Number); out.unshift([cx, cy]); c = prev.get(c) ?? null }
        return out
      }
      q.push([nx, ny])
    }
  }
  return null
}
// NPCs de conversa com pontos de patrulha andam devagar entre eles (param quando o herói está ao lado)
setInterval(() => {
  if (st.mode !== 'village' || world.editorOpen || (st.panel && !sideOpen())) return
  for (const n of npcsHere()) {
    if (!patrols(n)) continue
    const a = npcActors.get(n.id)
    if (!a || a.walking) continue
    const [x, y] = npcXY(n)
    if (Math.abs(x - vil.pos[0]) + Math.abs(y - vil.pos[1]) <= 1) continue
    const pts = n.patrol!
    let i = vil.patrolIdx.get(n.id) ?? 0
    if (pts[i][0] === x && pts[i][1] === y) { i = (i + 1) % pts.length; vil.patrolIdx.set(n.id, i) }
    const path = villagePath([x, y], [pts[i]], (cx, cy) => standable(vmap(), cx, cy) && !npcAt(cx, cy) && !(cx === vil.pos[0] && cy === vil.pos[1]))
    if (!path?.length) continue
    vil.npcPos.set(n.id, path[0])
    void scene.walkActor(a, [path[0]], 420)
  }
}, 1400)
type Target = { kind: 'npc'; npc: Npc } | { kind: 'gate'; portal: Portal } | { kind: 'spot'; id: string } | null
function targetAt(x: number, y: number): Target {
  const n = npcTap(x, y)
  if (n) return { kind: 'npc', npc: n }
  const p = portalsHere().find((pp) => pp.cells.some(([gx, gy]) => gx === x && gy === y))
  if (p) return { kind: 'gate', portal: p }
  const s = spotsHere().find((sp) => sp.cells.some(([sx, sy]) => sx === x && sy === y))
  if (s) return { kind: 'spot', id: s.id }
  return null
}
function villageTap(c: XY) {
  if (st.panel && !sideOpen()) return
  const [x, y] = c
  const t = targetAt(x, y)
  let goals: XY[]
  if (t?.kind === 'npc') { const n = t.npc, [nx, ny] = npcXY(n); goals = [...(patrols(n) ? [] : [n.stand]), ...(n.facing < 0 ? [[nx - 1, ny], [nx, ny + 1], [nx + 1, ny], [nx, ny - 1]] : [[nx + 1, ny], [nx, ny + 1], [nx - 1, ny], [nx, ny - 1]]) as XY[]] }
  else if (t?.kind === 'spot' && !walkable(x, y)) {
    const cells = spotsHere().find((s) => s.id === t.id)!.cells
    goals = cells.flatMap(([cx, cy]) => [[cx + 1, cy], [cx - 1, cy], [cx, cy + 1], [cx, cy - 1]] as XY[])
  } else goals = [[x, y]]
  goals = goals.filter(([gx, gy]) => walkable(gx, gy))
  let path = villagePath(vil.pos, goals)
  // com NPC, prefere parar de frente para ele (à esquerda na tela), sem esconder ninguém atrás do herói
  if (t?.kind === 'npc' && path && !patrols(t.npc)) {
    const front = villagePath(vil.pos, goals.slice(0, 1))
    if (front && front.length <= path.length + 2) path = front
  }
  if (!path) { hint('Não dá para chegar ali'); return }
  if (!t) scene.setHighlights({ move: [x, y] })
  void walk(path, t, t?.kind === 'npc' ? npcXY(t.npc) : [x, y])
}
async function walk(path: XY[], t: Target, look: XY) {
  const my = ++vil.token
  if (!vil.hero) return
  // espera o passo em andamento terminar antes de seguir o novo caminho
  while (vil.walking) { await new Promise((r) => setTimeout(r, 20)); if (my !== vil.token) return }
  vil.walking = true
  const a = vil.hero
  await scene.walkActor(a, path, 170, () => my !== vil.token)
  vil.pos = [a.x, a.y]
  vil.walking = false
  if (my !== vil.token) return
  scene.setHighlights({})
  const lc = scene.g.center(look[0], look[1])
  if (lc.x !== a.c.x) a.face(lc.x > a.c.x ? 1 : -1)
  villageHint()
  if (t) interact(t)
  else { const p = portalsHere().find((pp) => pp.cells.some(([gx, gy]) => gx === vil.pos[0] && gy === vil.pos[1])); if (p) interact({ kind: 'gate', portal: p }) }
}
function openHuntsFromVillage(fromScout = false) {
  // tutorial: o portão abre direto na Cripta do Sino, já destacada
  if (tutStep() === 'portao' || tutStep() === 'caca') { advanceToHunt(); st.hunt = 'cripta' }
  openHunts(fromScout)
}
function advanceToHunt() { if (tutStep() === 'portao') { st.char!.tutorial = 'caca'; send({ t: 'tutorial', step: 'caca' }); renderTutorial() } }
function interact(t: NonNullable<Target>) {
  if (t.kind === 'gate') return t.portal.to === 'mapa' && t.portal.map ? travel(t.portal.map, t.portal.entry) : openHuntsFromVillage()
  if (t.kind === 'npc' && roleOf(t.npc) === 'lia') {
    const step = tutStep()
    const cp = st.char?.chapter?.step
    let line = step ? liaLine(step) : 'Quando quiser companhia, é só me chamar no portão. Eu seguro a linha de frente e protejo quem estiver ferido do meu lado.'
    if (!step && cp === 'sino') {
      line = 'Você ouviu? O sino da praça tocou sozinho. Chega perto: essa marca no bronze é a mesma do sino da Cripta. Leva isso ao Ivo, na oficina.'
      if (!world.testing) send({ t: 'chapter', step: 'lia' })
    } else if (!step && cp === 'oficina') line = 'O Ivo está na forja, ali na oficina. Ele vai saber de onde vem essa marca.'
    return showModal(`<div class="sheet talk"><div class="npc-head"><span data-sprite="${esc(t.npc.sprite)}"></span><div><h2>${esc(t.npc.name)}</h2><p>“${esc(line)}”</p></div></div>${liaOffer()}${sheetFoot()}</div>`, 'talk'), stills()
  }
  if (t.kind === 'npc') {
    const role = roleOf(t.npc)
    if (role === 'ivo') return openWorkshop(true)
    if (role === 'mercador') return openShop()
    if (role === 'batedora') return openHuntsFromVillage(true)
    // NPC de conversa (criado no editor de mundo): a fala dele
    return showModal(`<div class="sheet talk"><div class="npc-head"><span data-sprite="${esc(t.npc.sprite)}"></span><div><h2>${esc(t.npc.name)}</h2><p>“${esc(t.npc.dialog || '…')}”</p></div></div>${sheetFoot()}</div>`, 'talk'), stills()
  }
  const s = spotsHere().find((x) => x.id === t.id)!
  if (s.action === 'loja' || (!s.action && s.id === 'banca')) return openShop()
  if (s.action === 'oficina' || (!s.action && s.id === 'oficina')) return openWorkshop(true)
  if (s.action === 'cacadas') return openHuntsFromVillage()
  const cp = st.char?.chapter?.step
  const text = t.id !== 'sino' || vil.map !== 'vila' ? s.text
    : cp === 'fim' ? 'Refundido com o bronze do Sino Partido, com fita azul nova. Agora só toca quando alguém volta da caça.'
    : cp && !st.char?.tutorial ? 'O sino tocou sozinho. No bronze há uma marca riscada que não estava aqui antes: um sino rachado ao meio.' : s.text
  showModal(`<div class="sheet talk"><h2>${esc(s.name)}</h2><p>${esc(text)}</p>${sheetFoot()}</div>`, 'talk')
}
function nearbyTarget(): Target {
  const [x, y] = vil.pos
  for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const t = targetAt(x + dx, y + dy); if (t) return t }
  return targetAt(x, y)
}
function villageHint() {
  const t = nearbyTarget()
  const verb = (n: Npc) => { const r = roleOf(n); return r === 'mercador' ? 'negociar' : r === 'lia' ? 'conversar ou contratar' : r === 'ivo' ? 'abrir a oficina' : r === 'batedora' ? 'ver as caçadas' : 'conversar' }
  const line = t?.kind === 'npc' ? `${t.npc.name} · toque para ${verb(t.npc)}`
    : t?.kind === 'gate' ? (t.portal.to === 'mapa' ? `${t.portal.name} · toque para atravessar` : `${t.portal.name || 'Portão da vila'} · toque para escolher uma caçada`)
    : t?.kind === 'spot' ? spotsHere().find((s) => s.id === t.id)!.name
    : 'Toque no chão para andar · teclado: WASD ou setas'
  setChatLine({ who: vmap().name ?? 'Vila', text: line, kind: 'system' })
}
// ------------------------------------------------------------------ editor de mundo (só administradores; o servidor confere cada operação)
let editorMod: Promise<typeof import('./editor/editor.ts')> | null = null
let editor: import('./editor/editor.ts').WorldEditor | null = null
async function applyWorld(docs: MapDoc[], assets: CustomAsset[]) {
  world.assets = assets
  await scene.addAssets(assets)
  let touched = false
  for (const d of docs) { try { applyDoc(d); if (d.id === vil.map) touched = true } catch { /* documento inválido: fica o mapa anterior */ } }
  if (touched && st.mode === 'village' && !world.editorOpen && !world.testing) showExplore(null)
}
function renderAdmin() {
  const b = document.getElementById('veditor')
  if (b) b.hidden = !world.admin
}
function openEditor(back?: string) {
  if (!world.admin) return
  if (st.mode === 'battle' && !world.testing) return toast('Termine a batalha antes de abrir o Editor de Mundo', true)
  if (st.mode !== 'village' && st.mode !== 'battle') return toast('Entre no mundo com um herói para abrir o Editor de Mundo', true)
  if (st.panel) closePanel(false)
  hideTip()
  world.editorOpen = true
  vil.token++ // para a caminhada em andamento (a vila fica pausada)
  const from = back ?? world.testing?.map
  if (world.testing?.kind === 'explore') send({ t: 'editor', op: 'testing', on: false })
  world.testing = null
  renderTestBar()
  editorMod ??= import('./editor/editor.ts')
  void editorMod.then((mod) => {
    editor ??= new mod.WorldEditor({
      scene,
      token: () => store.get(TOKEN_KEY),
      toast,
      assets: () => world.assets,
      setAssets: async (list) => { await applyWorld([], list) },
      close: closeEditor,
      testExplore,
      testArena,
    })
    void editor.show(from ?? (vil.map.startsWith('~') ? undefined : vil.map))
  }).catch(() => { world.editorOpen = false; toast('Não foi possível carregar o editor', true) })
}
function closeEditor() {
  world.editorOpen = false
  delete MAPS['~editor']
  if (st.mode === 'battle') return
  if (!MAPS[vil.map] || vil.map.startsWith('~')) vil.map = 'vila'
  showExplore(standable(vmap(), vil.pos[0], vil.pos[1]) ? null : 'spawn')
}
// teste de mapa de andar: anda pelo rascunho aqui mesmo; o servidor bloqueia loja, oficina e progresso e as caçadas viram teste
function testExplore(doc: MapDoc) {
  world.editorOpen = false
  world.testing = { kind: 'explore', map: doc.id }
  const def = compile(doc)
  def.id = '~ed-test'
  MAPS['~ed-test'] = def
  vil.map = '~ed-test'
  send({ t: 'editor', op: 'testing', on: true })
  showExplore(doc.entries[0]?.id ?? null)
  toast('Teste do mapa: nada do que acontecer aqui fica salvo')
}
function testArena(id: string, region: string, first: boolean) {
  world.editorOpen = false
  world.testing = { kind: 'arena', map: id }
  send({ t: 'editor', op: 'test', map: id, region, first })
}
function renderTestBar() {
  let bar = document.getElementById('testbar')
  if (!world.testing) { if (bar) bar.hidden = true; return }
  if (!bar) {
    bar = document.createElement('div')
    bar.id = 'testbar'
    bar.innerHTML = '<b>TESTE DO EDITOR</b><span>sem XP, ouro ou itens · nada é salvo</span><button class="btn small" id="testback">Voltar ao editor</button>'
    document.body.appendChild(bar)
    bar.querySelector('#testback')!.addEventListener('click', () => {
      if (world.testing?.kind === 'arena') { send({ t: 'editor', op: 'endTest' }); return } // a resposta 'village' reabre o editor
      openEditor()
    })
  }
  bar.hidden = false
}
function stepKey(dx: number, dy: number) {
  if (st.panel && !sideOpen()) return
  if (vil.walking) return
  const nx = vil.pos[0] + dx, ny = vil.pos[1] + dy
  const t = targetAt(nx, ny)
  if (!walkable(nx, ny)) { if (t) interact(t); return }
  void walk([[nx, ny]], null, [nx, ny])
}
function onKey(e: KeyboardEvent) {
  if (e.key === 'F8') { e.preventDefault(); if (world.admin && !world.editorOpen) openEditor(); return }
  if (world.editorOpen) return
  const typing = (e.target as HTMLElement).tagName === 'INPUT'
  if (e.key === 'Escape' && st.panel) return closePanel()
  if (typing) return
  if (st.mode === 'village') {
    const k = e.key.toLowerCase()
    const dir: Record<string, XY> = { arrowup: [0, -1], w: [0, -1], arrowright: [1, 0], d: [1, 0], arrowdown: [0, 1], s: [0, 1], arrowleft: [-1, 0], a: [-1, 0] }
    if (dir[k]) { e.preventDefault(); stepKey(...dir[k]) }
    if ((k === 'enter' || k === 'e' || k === ' ') && !st.panel) { const t = nearbyTarget(); if (t) { e.preventDefault(); interact(t) } }
    if (k === 'i' || k === 'm') openSheet('mochila')
    return
  }
  if (st.mode === 'battle' && e.key === 'Enter' && !st.panel && isMyTurn()) onConfirm()
}

// ------------------------------------------------------------------ batalha
function enterBattle() {
  st.mode = 'battle'
  document.body.className = 'mode-battle'
  renderTestBar()
  $('select').hidden = true
  if (st.panel === 'shop' || st.panel === 'hunts' || st.panel === 'talk' || st.panel === 'craft' || st.panel === 'company') closePanel(false)
  scene.clearUnits()
  st.turnKey = ''
}

function enqueue(room: RoomState, events: Ev[]) {
  backlog++
  chain = chain.then(async () => {
    if (st.mode !== 'battle') { backlog--; return }
    const prev = st.room
    scene.hostId = room.hostId
    if (!prev || (prev.battle.id !== room.battle.id && !events.some((e) => e.k === 'start')) || prev.id !== room.id || !scene.views.size) scene.sync(room.battle)
    scene.speed = backlog > 2 ? 3 : backlog > 1 ? 1.6 : 1
    if (events.some((e) => e.k !== 'say' && e.k !== 'mark')) { scene.setHighlights({}); hideTip() }
    st.room = { ...room, battle: prev?.battle ?? room.battle }
    // aba em segundo plano: requestAnimationFrame para, então aplica o estado sem animar
    if (document.hidden) { for (const e of events) onEvent(e) }
    else await scene.play(events, room.battle)
    st.room = room
    if (st.mode === 'battle') scene.sync(room.battle)
    backlog--
    afterState(events)
  }).catch((e) => { backlog = Math.max(0, backlog - 1); console.error(e) })
}

function onEvent(e: Ev) {
  if (e.k === 'say') setChatLine({ who: e.who, text: e.text, kind: e.kind } as ChatMsg)
  if (e.k === 'end' && st.room?.patrol.on) toast(e.status === 'victory' ? 'Incursão vencida! Coletando recompensas…' : 'O herói caiu. Patrulha interrompida.')
}

const battle = (): Battle | null => st.room?.battle ?? null
const mine = (): Unit | undefined => battle()?.units.find((u) => u.owner === st.me)
const regionOf = (): RegionId => st.room?.region ?? 'cripta'
function patrolControls() {
  const r = st.room
  return !!r && r.kind === 'solo' && (r.patrol.on || !!r.autoFight) && r.patrol.takeover !== 'manual'
}
const tactics = (): Tactics => sanitizeTactics(st.char?.tactics)
function isMyTurn() {
  const b = battle()
  if (st.mode !== 'battle' || !b || b.status !== 'active' || backlog > 0) return false
  const u = current(b)
  return !!u && u.owner === st.me && !patrolControls()
}
const unlockedPatrol = (r: RegionId = regionOf()) => !!st.char?.regions.includes(patrolKey(r))

function afterState(events: Ev[]) {
  const b = battle()
  if (!b) return
  const tk = `${b.id}:${b.round}:${b.turn}`
  if (isMyTurn() && tk !== st.turnKey) {
    st.turnKey = tk
    const me = mine()!
    st.sel.item = null
    // padrão: o mago mira a Tempestade; as outras classes, a ação básica. Escudo, cura, selo e salto ficam para o jogador escolher
    const attacks = [...(me.cls === 'mago' || !me.cls ? [...me.spells, me.basic] : [me.basic, ...me.spells])].filter((sp) => SPELLS[sp].target === 'enemy' || (SPELLS[sp].target === 'cell' && ['damage', 'freeze'].includes(SPELLS[sp].effect)))
    if (!st.sel.spell || !canUse(me, st.sel.spell, b) || !attacks.includes(st.sel.spell)) st.sel.spell = attacks[0] ?? me.basic
    st.sel.move = null
    st.sel.showRange = false
    st.sel.target = autoTarget(st.sel.spell)
    // a habilidade mantida do turno anterior ficou sem alvo? tenta os outros ataques
    if (!st.sel.target) for (const sp of attacks) { const t = autoTarget(sp); if (t) { st.sel.spell = sp; st.sel.target = t; break } }
    // dica de combate da classe, uma vez por batalha
    if (b.id !== st.classTipShown && !st.char?.tutorial && me.cls) { st.classTipShown = b.id; hint(classTip(me.cls), 5200) }
  } else if (isMyTurn()) {
    const me = mine()!
    if (st.sel.spell && (!st.sel.target || !evaluate(b, me, st.sel.spell, st.sel.target[0], st.sel.target[1]).ok)) st.sel.target = autoTarget(st.sel.spell)
    st.sel.move = null
  }
  if (st.room?.kind === 'coop' && st.char && !st.askedName && st.room.guests?.includes(st.me) && st.char.name === st.room.names[st.room.hostId]) {
    st.askedName = true
    openName()
  }
  if (events.some((e) => e.k === 'end') && !st.room?.patrol.on) st.dismissed = ''
  if (events.some((e) => (e.k === 'cast' || e.k === 'item' || e.k === 'skip') && e.u === mine()?.id)) tut.battleTipDone = true
  render()
}

function autoTarget(spell: SpellId | null): XY | null {
  const b = battle(), me = mine()
  if (!b || !me || !spell) return null
  const s = SPELLS[spell]
  if (s.target === 'ally' || s.target === 'self') return [me.x, me.y]
  if (s.effect === 'dash') return null // o jogador escolhe para onde saltar
  if (s.effect === 'seal') return evaluate(b, me, spell, me.x, me.y).ok ? [me.x, me.y] : null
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
  if (st.sel.item && !u) st.sel.item = null
  const s = st.sel.spell ? SPELLS[st.sel.spell] : null
  if (st.sel.move && st.sel.move.x === x && st.sel.move.y === y) return onConfirm()
  if (u && u.team !== me.team) {
    st.sel.move = null
    st.sel.item = null
    if (!s || !(s.target === 'enemy' || (s.target === 'cell' && ['damage', 'freeze'].includes(s.effect)))) st.sel.spell = me.basic
    const sp = SPELLS[st.sel.spell!]
    const cur = st.sel.target ? evaluate(b, me, st.sel.spell!, st.sel.target[0], st.sel.target[1]) : null
    const inArea = (sp.area || sp.shape === 'line') && cur?.ok && cur.cells.some(([ax, ay]) => ax === x && ay === y)
    const ev = evaluate(b, me, st.sel.spell!, x, y)
    if (inArea) { /* só consulta: mantém a mira que já pega esse inimigo */ }
    else if (ev.ok) st.sel.target = [x, y]
    else hint(`${u.name}: ${ev.reason ?? 'fora do alcance'} (${sp.name}, alcance ${spellRange(me, st.sel.spell!)})`)
  } else if (u) {
    st.sel.move = null
    if (s?.target === 'ally') {
      if (dist(me.x, me.y, x, y) <= spellRange(me, st.sel.spell!)) st.sel.target = [x, y]
      else hint('Aliado fora do alcance')
    }
  } else {
    const reach = b.moved ? null : reachable(b, me)
    const node = reach?.get(key(x, y))
    const path = node && node.d > 0 ? pathTo(reach!, x, y) : null
    // salto, alavanca, selo e tiro em linha: tocar numa casa mira (em vez de andar)
    const aimFirst = !!s && s.target === 'cell' && (s.effect !== 'damage' || s.shape === 'line') && evaluate(b, me, st.sel.spell!, x, y).ok
    if (aimFirst) {
      st.sel.move = null
      st.sel.target = [x, y]
    } else if (path) {
      st.sel.move = { x, y, path }
    } else if (s && s.target === 'cell' && dist(me.x, me.y, x, y) <= spellRange(me, st.sel.spell!)) {
      st.sel.move = null
      st.sel.target = [x, y]
    } else {
      st.sel.move = null
      hint(b.moved ? 'Você já andou neste turno' : me.slowed ? 'Preso na teia: movimento reduzido' : 'Casa fora do alcance de movimento')
    }
  }
  st.sel.showRange = true
  render()
}

function onConfirm() {
  const b = battle()
  const r = st.room
  if (!b || !r) return
  if (b.status === 'lobby') { if (r.hostId === st.me) send({ t: 'coop', cmd: 'start' }); else send({ t: 'coop', cmd: 'ready', ready: !r.ready[st.me] }); return }
  if (b.status !== 'active') { if (r.hostId === st.me) send({ t: 'next' }); return }
  if (!isMyTurn()) return
  const me = mine()!
  if (st.sel.move) {
    send({ t: 'act', a: { type: 'move', x: st.sel.move.x, y: st.sel.move.y } })
    st.sel.move = null
    return
  }
  if (st.sel.item) { send({ t: 'act', a: { type: 'item', item: st.sel.item } }); st.sel.item = null; return }
  if (!st.sel.spell) { send({ t: 'act', a: { type: 'end' } }); return }
  const t = st.sel.target
  if (!t) return hint('Escolha um alvo no tabuleiro')
  const ev = evaluate(b, me, st.sel.spell, t[0], t[1])
  if (!ev.ok) return hint(ev.reason ?? 'Alvo inválido')
  send({ t: 'act', a: { type: 'cast', spell: st.sel.spell, x: t[0], y: t[1] } })
}

function selectSpell(id: SpellId) {
  if (!isMyTurn()) { toast(SPELLS[id].name + ': ' + spellDesc(id)); return }
  st.sel.item = null
  if (st.sel.spell === id) { st.sel.spell = null; st.sel.target = null }
  else { st.sel.spell = id; st.sel.target = autoTarget(id); st.sel.move = null; st.sel.showRange = true }
  render()
}
function selectItem(id: string) {
  if (!isMyTurn()) { toast(ITEMS[id].name + ': ' + ITEMS[id].desc); return }
  st.sel.item = st.sel.item === id ? null : id
  st.sel.move = null
  render()
}

// ------------------------------------------------------------------ desenho da interface
function renderCard() {
  const ch = st.char
  if (!ch) return
  const es = effectiveStats(ch)
  const me = st.mode === 'battle' ? mine() : undefined
  const hp = me ? me.hp : es.hpMax, hpMax = me ? me.hpMax : es.hpMax
  const mp = me ? me.mp : es.mpMax, mpMax = me ? me.mpMax : es.mpMax
  ;($('portraitImg') as HTMLImageElement).src = portraitOf(ch.classe, ch.look)
  $('heroName').textContent = ch.name
  const free = st.mode !== 'battle' ? attrPointsAt(ch.level) - ATTRS.reduce((a, k) => a + (ch.attrs?.[k] ?? 0), 0) + (talentPointsAt(ch.level) - (ch.talents?.length ?? 0)) : 0
  $('heroSub').textContent = `${CLASSES[ch.classe]?.name ?? 'Mago'} · Nv. ${ch.level} · ${ch.gold} ouro${free > 0 ? ' · ' + free + ' ponto' + (free > 1 ? 's' : '') + ' livre' + (free > 1 ? 's' : '') : ''}`
  $('portrait').classList.toggle('pulse', free > 0)
  $('mpTxt').title = CLASSES[ch.classe]?.res ?? 'Mana'
  $('hpFill').style.width = (100 * hp) / hpMax + '%'
  $('mpFill').style.width = (100 * mp) / mpMax + '%'
  $('hpTxt').textContent = `${hp} / ${hpMax}`
  $('mpTxt').textContent = `${mp} / ${mpMax}`
}

function render() {
  if (st.mode !== 'battle') return
  renderTutorial()
  const r = st.room, b = battle()
  if (!r || !b) return
  const cur = current(b)
  const me = mine()
  const my = isMyTurn()
  const rname = REGIONS[regionOf()]?.name ?? 'Cripta do Sino'
  const ttl = (rname.length > 18 && innerWidth < 520 ? rname.split(' ')[0] : rname) + (r.variant === 'desafio' ? ' · Desafio' : b.stages && b.stages > 1 ? ` · ${b.stage}/${b.stages}` : '')
  $('title').textContent = ttl
  $('title').classList.toggle('long', ttl.length > 18)
  renderGoal(b)

  const badge = $('turn')
  let bt = 'SEU TURNO', bc = ''
  if (b.status === 'lobby') { bt = r.code ? 'SALA ' + r.code : 'SALA'; bc = 'wait' }
  else if (b.status === 'victory') { bt = 'VITÓRIA'; bc = r.patrol.on ? 'patrol' : '' }
  else if (b.status === 'defeat') { bt = r.result?.retreat ? 'RECUO' : 'DERROTA'; bc = 'enemy' }
  else if (patrolControls()) { bt = r.patrol.on ? 'PATRULHANDO' : 'AUTOMÁTICO'; bc = 'patrol' }
  else if (cur?.owner === st.me) { bt = 'SEU TURNO' }
  else if (cur?.team === 'enemy') { bt = 'TURNO INIMIGO'; bc = 'enemy' }
  else if (cur) { bt = 'TURNO DE ' + cur.name.toUpperCase(); bc = 'wait' }
  badge.textContent = bt
  badge.className = 'badge ' + bc
  const pill = $('pill')
  pill.hidden = true
  pill.className = 'pill'
  if (r.kind === 'solo' && r.hostId === st.me && unlockedPatrol() && !st.char?.tutorial) { // no tutorial a patrulha fica para depois
    if (!r.patrol.on && !r.autoFight) {
      // modo da tática: Automática patrulha (luta e repete); Semiautomática luta só esta caçada; Manual não oferece
      const mode = tactics().mode
      if (mode === 'auto') { pill.hidden = false; pill.textContent = '▶ Patrulhar'; pill.dataset.act = 'patrol' }
      else if (mode === 'semi' && b.status === 'active') { pill.hidden = false; pill.textContent = '▶ Lutar por mim'; pill.dataset.act = 'semi' }
    } else if (r.patrol.takeover === 'manual') { pill.hidden = false; pill.textContent = r.patrol.on ? '↩ Devolver à patrulha' : '↩ Devolver à IA'; pill.className = 'pill on'; pill.dataset.act = 'resume' }
  } else if (r.kind === 'solo' && r.hostId === st.me && !st.char?.tutorial && !r.autoFight && tactics().mode === 'semi' && b.status === 'active') {
    // o semiautomático não precisa da região vencida
    pill.hidden = false; pill.textContent = '▶ Lutar por mim'; pill.dataset.act = 'semi'
  } else if (r.autoFight && r.patrol.takeover === 'manual' && r.hostId === st.me) { pill.hidden = false; pill.textContent = '↩ Devolver à IA'; pill.className = 'pill on'; pill.dataset.act = 'resume' }
  $('retreat').hidden = !(b.status === 'active' && r.hostId === st.me && !r.patrol.on)

  const last = r.chat.at(-1)
  if (last) setChatLine(last)
  else setChatLine({ who: '', text: r.kind === 'solo' ? (r.companion === 'lia' ? 'Lia está com você nesta caçada.' : 'Caçada solo.') : 'Toque para conversar com o grupo.', kind: 'system' })
  const unread = r.chat.filter((m) => m.kind === 'player' && m.pid !== st.me && m.id > st.chatSeen).length
  const cb = $('chatBadge')
  cb.hidden = !unread || st.panel === 'chat'
  cb.textContent = String(unread)
  if (st.panel === 'chat') st.chatSeen = r.chat.at(-1)?.id ?? 0

  renderCard()

  const patrolBar = patrolControls()
  $('actions').hidden = patrolBar
  $('patrolbar').hidden = !patrolBar
  if (patrolBar) renderPatrol(r)
  else renderActions(r, b, me, my)

  if (my && me && backlog === 0) {
    const h: Parameters<typeof scene.setHighlights>[0] = {}
    if (st.sel.move) {
      const reach = reachable(b, me)
      h.reach = [...reach.values()].filter((n) => n.d > 0 && n.stand).map((n) => [n.x, n.y] as XY)
      h.path = st.sel.move.path.slice(0, -1)
      h.move = [st.sel.move.x, st.sel.move.y]
    } else if (st.sel.item) {
      h.ally = [[me.x, me.y]]
    } else if (st.sel.spell) {
      const s = SPELLS[st.sel.spell]
      // o salto é escolha de destino, como o Mover: casas em azul bem visíveis
      if (s.effect === 'dash') h.reach = rangeCells(me, st.sel.spell, b)
      else if (st.sel.showRange || s.shape === 'line' || s.effect === 'lever') h.range = rangeCells(me, st.sel.spell, b)
      if (st.sel.target) {
        const ev = evaluate(b, me, st.sel.spell, st.sel.target[0], st.sel.target[1])
        if (s.target === 'ally') h.ally = [st.sel.target, ...ev.targets.filter((t) => t.x !== st.sel.target![0] || t.y !== st.sel.target![1]).map((t) => [t.x, t.y] as XY)]
        else if (s.effect === 'shield' || s.effect === 'dash') h.ally = s.effect === 'dash' ? [st.sel.target] : ev.targets.map((t) => [t.x, t.y] as XY)
        else if (s.effect === 'seal') h.ally = ev.cells.length ? ev.cells : areaCells(st.sel.spell, st.sel.target[0], st.sel.target[1], me)
        // a prévia mostra exatamente as casas que a habilidade pega (cruz, quadrado com talento, linha até o pilar)
        else h.aoe = ev.cells.length ? ev.cells : s.area ? areaCells(st.sel.spell, st.sel.target[0], st.sel.target[1], me) : [st.sel.target]
      }
    }
    scene.setHighlights(h)
  } else if (backlog === 0) scene.setHighlights({})

  if (!st.panel || st.panel === 'result') {
    if (r.result && !r.patrol.on && st.dismissed !== b.id) openResult(r.result, r.region)
    else if (st.panel === 'result') closePanel(false)
  }
  if (st.panel === 'chat') renderChatPanel()
  positionTip()
}

function spellDesc(id: SpellId) {
  const s = SPELLS[id]
  return s.desc
}
function renderActions(r: RoomState, b: Battle, me: Unit | undefined, my: boolean) {
  const actions = $('actions')
  actions.classList.toggle('mine', my)
  const spells: SpellId[] = me ? [...me.spells] : [...(st.char?.prepared ?? [])]
  const basic: SpellId = me?.basic ?? CLASSES[st.char?.classe ?? 'mago'].basic
  const list: SpellId[] = [...spells, basic]
  if (me && b.forge && b.status === 'active') list.push('alavanca') // Fundição: qualquer herói pode operar a alavanca
  const skills = $('skills')
  skills.innerHTML = ''
  for (const id of list) {
    const s = SPELLS[id]
    const cost = spellCost(me, id)
    const btn = document.createElement('button')
    btn.className = 'skill' + (st.sel.spell === id && !st.sel.item && my ? ' sel' : '') + (s.basic ? ' basic' : '') + (me && me.mp < cost ? ' off' : '') + (s.free && b.dashed ? ' off' : '')
    btn.title = `${s.name} — ${spellDesc(id)}`
    btn.setAttribute('aria-label', `${s.verb}: ${s.name}`)
    btn.innerHTML = `<img alt="" src="${art(s.icon)}">` + (cost ? `<span class="cost">${cost}</span>` : '') + `<span class="verb">${esc(s.verb)}</span>`
    btn.onclick = () => selectSpell(id)
    skills.appendChild(btn)
  }
  for (const [id, q] of Object.entries(me?.potions ?? {})) {
    if (!q) continue
    const btn = document.createElement('button')
    btn.className = 'skill potion' + (st.sel.item === id && my ? ' sel' : '')
    btn.title = `${ITEMS[id].name} — ${ITEMS[id].desc}`
    btn.setAttribute('aria-label', ITEMS[id].name)
    btn.innerHTML = `<img alt="" src="${art('item_' + id)}"><span class="cost">×${q}</span><span class="verb">Beber</span>`
    btn.onclick = () => selectItem(id)
    skills.appendChild(btn)
  }
  // muitos botões (alavanca, poções): o texto da ação sobe para uma linha própria no celular
  actions.classList.toggle('many', skills.children.length >= 5)
  const name = $('spellName'), meta = $('spellMeta'), btn = $<HTMLButtonElement>('confirm')
  btn.className = 'confirm'
  btn.disabled = false
  if (b.status === 'lobby') return renderLobby(r, name, meta, btn)
  if (b.status !== 'active') {
    const more = r.result?.status === 'victory' && (r.result.stage ?? 1) < (r.result.stages ?? 1)
    name.textContent = b.status === 'victory' ? (more ? `Encontro ${r.result!.stage} de ${r.result!.stages} vencido` : 'Região limpa') : r.result?.retreat ? 'Você recuou' : 'Derrota'
    meta.textContent = r.hostId === st.me ? (more ? 'Siga para o próximo encontro' : 'Caçar de novo ou voltar à vila') : 'Aguardando o anfitrião'
    btn.textContent = 'Voltar à vila'
    btn.className = 'confirm move'
    btn.onclick = () => send({ t: 'leave' })
    btn.disabled = !!r.result?.story && r.hostId === st.me
    if (r.kind === 'coop' && r.hostId !== st.me) {
      // no grupo, o convidado marca Pronto para a próxima incursão (ou sai pelo painel do resultado)
      btn.textContent = r.ready[st.me] ? 'Pronto ✓' : 'Pronto p/ próxima'
      btn.className = 'confirm' + (r.ready[st.me] ? ' move' : '')
      btn.onclick = () => send({ t: 'coop', cmd: 'ready', ready: !r.ready[st.me] })
      btn.disabled = false
    }
    return
  }
  btn.onclick = onConfirm
  if (my && st.sel.move) {
    name.textContent = 'Mover'
    meta.textContent = `${st.sel.move.path.length} casa(s)${me?.slowed ? ' · preso na teia' : ''}${b.forge?.warn.some(([x, y]) => x === st.sel.move!.x && y === st.sel.move!.y) ? ' · ⚠ piso aceso: vai descarregar!' : ''} · toque de novo para confirmar`
    btn.textContent = 'Mover'
    btn.className = 'confirm move'
    return
  }
  if (my && st.sel.item) {
    const it = ITEMS[st.sel.item]
    name.textContent = it.name
    meta.textContent = `${it.desc}`
    btn.textContent = 'Beber'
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
  const res = CLASSES[me?.cls ?? st.char?.classe ?? 'mago']?.res ?? 'Mana'
  name.textContent = s.name
  btn.textContent = s.verb
  const cost = spellCost(me, spell)
  let info = `${cost ? cost + ' de ' + res.toLowerCase() : 'sem custo'}${s.free ? ' · não gasta a ação' : ''} · alcance ${s.target === 'self' ? 'você' : spellRange(me, spell)}`
  if (my && me) {
    const t = st.sel.target
    const ev = t ? evaluate(b, me, spell, t[0], t[1]) : null
    if (!ev?.ok) {
      btn.disabled = true
      const why = ev?.reason ?? (s.effect === 'dash' ? 'Toque numa casa a até ' + spellRange(me, spell) + ' de distância' : s.effect === 'lever' ? 'Fique ao lado de uma alavanca' : foesOf(b, me).length ? 'Sem alvo ao alcance' : 'Sem alvo')
      info = `<span class="warn">${esc(why)}</span>`
    } else info += ' · ' + effectPreview(b, me, spell, ev)
    meta.innerHTML = info + (b.moved || b.acted || !ev?.ok ? `<br><button id="pass">passar turno</button>` : '')
    $('pass')?.addEventListener('click', () => send({ t: 'act', a: { type: 'end' } }))
  } else {
    btn.disabled = true
    meta.textContent = info
  }
}

// o que a habilidade vai fazer, com as mesmas contas do combate
function effectPreview(b: Battle, me: Unit, spell: SpellId, ev: ReturnType<typeof evaluate>) {
  const s = SPELLS[spell]
  if (s.effect === 'shield') return `escudo de ${shieldOf(me, spell)}${ev.targets.length > 1 ? ' em ' + ev.targets.length + ' aliados' : ''} por ${s.turns ?? 2} turnos`
  if (s.effect === 'heal') { const t = ev.targets[0]; const v = healOf(me, spell); return `cura ${t ? Math.min(v, t.hpMax - t.hp) : v}${t && t.hp >= t.hpMax ? ' (vida cheia)' : ''} em ${esc(t?.id === me.id ? 'você' : t?.name ?? '')}` }
  if (s.effect === 'taunt') {
    const res = (ev.resisted ?? []).map((u) => `${u.name} resiste (preparando golpe)`)
    return `provoca ${ev.targets.length} inimigo${ev.targets.length === 1 ? '' : 's'} por ${tauntTurns(me)} turnos${res.length ? ' · <span class="warn">' + esc(res.join(', ')) + '</span>' : ''}`
  }
  if (s.effect === 'seal') return `${ev.cells.length} casas por ${s.turns ?? 3} rodadas: −30% de dano e cura no turno`
  if (s.effect === 'dash') return 'salta sem perder a ação'
  if (s.effect === 'lever') return 'abre uma faixa segura e expõe o chefe (+50% de dano)'
  const dmg = ev.targets.map((u, i) => previewDamage(b, me, spell, u, i, ev.targets.length))
  const notes = [
    ev.targets.some((u) => guarded(b, u)) ? 'protegido' : '',
    ev.targets.some((u) => u.armor !== undefined && !u.exposed) ? 'couraça: use a alavanca' : '',
    ev.targets.some((u) => u.armor !== undefined && u.exposed) ? 'exposto +50%' : '',
    ev.targets.some((u) => u.taunt?.by === me.id) && me.talents?.includes('pal_golpe_firme') ? 'provocado +40%' : '',
    s.effect === 'freeze' ? 'congela' : '',
    sealAt(b, me.x, me.y)?.owner === me.id && spell === 'luz' ? 'dentro do Selo +2' : '',
  ].filter(Boolean)
  return `${ev.targets.length > 1 ? ev.targets.length + ' alvos · ' : ''}dano ${dmg.join(' + ') || '—'}${notes.length ? ' (' + notes.join(', ') + ')' : ''}`
}

// sala de grupo: quem está, com que classe, e quem marcou Pronto
function renderLobby(r: RoomState, name: HTMLElement, meta: HTMLElement, btn: HTMLButtonElement) {
  const ids = [r.hostId, ...(r.guests ?? [])]
  const units = r.battle.units
  name.textContent = (r.variant === 'desafio' ? 'Desafio da Fundição' : 'Sala · ' + (REGIONS[regionOf()]?.name ?? '')) + ` · ${ids.length}/${MAX_PARTY}`
  meta.innerHTML = ids.map((pid) => {
    const u = units.find((x) => x.owner === pid)
    const ok = pid === r.hostId || r.ready[pid]
    return `<span class="seat ${ok ? 'ok' : ''}">${esc(r.names[pid] ?? '?')} · ${esc(CLASSES[u?.cls ?? 'mago']?.name ?? '')} ${u?.level ?? ''}${pid === r.hostId ? ' · anfitrião' : ok ? ' · Pronto ✓' : ' · aguardando'}${r.online[pid] === false ? ' · offline' : ''}</span>`
  }).join('') + (ids.length < 2 ? `<br><small>Código <b>${r.code}</b> · toque em Grupo para convidar</small>` : '') + (st.turnLimit ? `<br><small>${Math.round(st.turnLimit / 1000)} s por turno; depois disso, a jogada automática age por você.</small>` : '')
  if (r.hostId === st.me) {
    const waiting = (r.guests ?? []).filter((g) => !r.ready[g])
    const few = r.variant === 'desafio' && ids.length < 2
    btn.textContent = few ? 'Faltam jogadores' : waiting.length ? 'Aguardando Pronto' : 'Começar'
    btn.disabled = few || waiting.length > 0
  } else {
    btn.textContent = r.ready[st.me] ? 'Pronto ✓' : 'Marcar Pronto'
    btn.className = 'confirm' + (r.ready[st.me] ? ' move' : '')
  }
}

function renderPatrol(r: RoomState) {
  const s = r.patrol.summary
  $('pbar-title').textContent = r.patrol.on ? 'Patrulhando' : 'Semiautomático'
  $('pstop').hidden = !r.patrol.on
  if (!r.patrol.on) $('pcount').textContent = '· esta caçada'
  else $('pcount').textContent = s ? `Incursão ${Math.max(1, s.incursions)} · ${s.wins} vitória${s.wins === 1 ? '' : 's'} · +${s.xp} XP` : ''
  $('preason').textContent = r.patrol.reason ? 'Decisão: ' + r.patrol.reason : 'Analisando o tabuleiro…'
  const take = $<HTMLButtonElement>('ptake')
  take.disabled = r.patrol.takeover === 'pending'
  take.textContent = r.patrol.takeover === 'pending' ? 'Assume no próximo turno…' : 'Assumir no próximo turno'
  const stop = $<HTMLButtonElement>('pstop')
  stop.className = 'ghost' + (r.patrol.stopAfter ? ' on' : '')
  stop.textContent = r.patrol.stopAfter ? 'Volta à vila após esta incursão ✓' : 'Encerrar após esta incursão'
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
  const b = battle()!
  const me = mine()
  const s = st.sel.spell ? SPELLS[st.sel.spell] : null
  const d = me ? dist(me.x, me.y, u.x, u.y) : 0
  const sight = me && s && s.target === 'enemy' && u.team === 'enemy' ? evaluate(b, me, st.sel.spell!, u.x, u.y) : null
  const by = u.taunt ? b.units.find((x) => x.id === u.taunt!.by) : null
  const extra = [
    u.cls ? CLASSES[u.cls].name + ' · nível ' + u.level : '',
    u.frozen ? 'congelado' : '', u.shield ? `escudo ${u.shield}` : '', u.webbed || u.slowed ? 'preso na teia' : '',
    u.taunt && by ? `provocado por ${by.name} · ${u.taunt.turns} turno${u.taunt.turns > 1 ? 's' : ''}` : '',
    u.charge?.length ? (u.behavior === 'bell' ? 'prepara a Badalada: saia das casas marcadas (resiste à provocação)' : 'marcou uma investida!') : '',
    u.armor !== undefined ? (u.exposed ? `exposto: dano cheio +50% (${u.exposed} rodada${u.exposed > 1 ? 's' : ''})` : 'couraça: só ' + Math.round(u.armor * 100) + '% do dano passa · use a alavanca') : '',
    guarded(b, u) ? 'protegido pela sentinela (metade do dano)' : '',
    sealAt(b, u.x, u.y) && u.team === 'ally' ? 'dentro do Selo (−30% de dano)' : '',
    sight ? (sight.ok ? `ao alcance (${d})` : sight.reason === 'Fora de alcance' ? `fora de alcance (${d}/${spellRange(me, st.sel.spell!)})` : sight.reason ?? '') : '',
  ].filter(Boolean).join(' · ')
  const hintTxt = u.enemy ? ENEMIES[u.enemy]?.hint : ''
  el.className = 'tip' + (u.team === 'ally' ? ' ally' : '')
  el.innerHTML = `<b>${esc(u.name)}${u.boss ? ' <span class="tag boss">chefe</span>' : ''}</b><div class="tbar"><i style="width:${(100 * u.hp) / u.hpMax}%"></i></div><small>Vida ${u.hp}/${u.hpMax} · ATQ ${u.atk} · DEF ${u.def} · MOV ${u.mov}${extra ? '<br>' + esc(extra) : ''}${hintTxt ? '<br><i>' + esc(hintTxt) + '</i>' : ''}</small>`
  el.hidden = false
  positionTip()
}
function positionTip() {
  if (!tipUnit) return
  const p = scene.unitScreen(tipUnit)
  const el = $('tip')
  if (!p) return hideTip()
  const bw = $('board').clientWidth
  el.style.left = Math.max(110, Math.min(bw - 110, p.x)) + 'px'
  el.style.top = Math.max(110, p.y - 40 * scene.scale) + 'px'
}
function hideTip() { tipUnit = null; $('tip').hidden = true }
let hintTimer: ReturnType<typeof setTimeout> | null = null
function hint(text: string, ms = 2600) {
  const el = $('hint')
  el.textContent = text
  el.hidden = !text
  if (hintTimer) clearTimeout(hintTimer)
  if (text && !st.sel.markMode) hintTimer = setTimeout(() => (el.hidden = true), ms)
}
// objetivo da região (pista do capítulo) e aviso do piso da Fundição, no canto do tabuleiro
function renderGoal(b: Battle) {
  let el = document.getElementById('goal')
  if (!el) { el = document.createElement('div'); el.id = 'goal'; el.className = 'goalchip'; $('board').appendChild(el) }
  const parts: string[] = []
  const g = b.goal
  if (g) parts.push(`<span class="${g.done ? 'ok' : g.failed ? 'bad' : ''}">${g.done ? '✓' : g.failed ? '✗' : '◆'} ${esc(g.text)}</span>`)
  if (b.forge?.warn.length && b.status === 'active') parts.push('<span class="hot">⚠ Casas listradas descarregam na próxima rodada: saia delas ou puxe uma alavanca</span>')
  el.innerHTML = parts.join('')
  el.hidden = !parts.length || st.mode !== 'battle'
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
  bindSelect()
  $('confirm').onclick = onConfirm
  $('portrait').onclick = () => openSheet('ficha')
  $('chat').onclick = () => (st.mode === 'village' ? (nearbyTarget() ? interact(nearbyTarget()!) : openChat()) : openChat())
  $('pill').onclick = () => { const a = $('pill').dataset.act; send({ t: 'patrol', cmd: a === 'resume' ? 'resume' : a === 'semi' ? 'semi' : 'start' }) }
  $('retreat').onclick = () => {
    showModal(`<div class="sheet"><h2>Recuar para a vila?</h2><p>A caçada termina sem recompensa. Poções já usadas não voltam. Seu progresso fica salvo.</p>
      <div class="btns"><button class="btn alt" data-act="close">Continuar lutando</button><button class="btn" data-act="retreat">Recuar</button></div></div>`, 'talk')
  }
  $('ptake').onclick = () => send({ t: 'patrol', cmd: 'takeover' })
  $('pstop').onclick = () => send({ t: 'patrol', cmd: st.room?.patrol.stopAfter ? 'cancelStop' : 'stopAfter' })
  $('coachSkip').onclick = () => {
    const cp = st.char?.chapter
    if (!st.char?.tutorial && cp) { st.chapterHidden = cp.step + ':' + cp.pistas.length; return renderTutorial() }
    if (!st.char?.tutorial) return
    st.char.tutorial = null
    tut.battleTipDone = true
    send({ t: 'tutorial', step: 'skip' })
    renderTutorial()
    toast('Tutorial pulado. Caçadas, Banca e Mochila ficam na barra de baixo.')
  }
  $('vbag').onclick = () => openSheet('mochila')
  $('vhunt').onclick = () => {
    // vai até o portão e abre o quadro de caças
    const gate = portalsHere().find((p) => p.to === 'cacadas')
    const path = gate ? villagePath(vil.pos, gate.cells.filter(([x, y]) => walkable(x, y))) : null
    advanceToHunt() // o atalho conta como chegar ao portão
    if (gate && path && path.length) void walk(path, { kind: 'gate', portal: gate }, gate.cells[0])
    else openHuntsFromVillage()
  }
  // longe da vila (mapa de andar do editor), Banca e Oficina abrem direto
  $('vshop').onclick = () => { const o = npcsHere().find((n) => roleOf(n) === 'mercador'); if (o) villageTap(npcXY(o)); else openShop() }
  $('vswitch').onclick = () => send({ t: 'switch' })
  $('veditor').onclick = () => openEditor()
  $('vcraft').onclick = () => { const i = npcsHere().find((n) => roleOf(n) === 'ivo'); if (i) villageTap(npcXY(i)); else openWorkshop(true) } // anda até o Ivo, na forja
  $('modal').addEventListener('click', (e) => {
    const t = e.target as HTMLElement
    if (t === $('modal') && st.panel !== 'name') return closePanel()
    const a = t.closest<HTMLElement>('[data-act]')
    if (!a) return
    const act = a.dataset.act!
    const arg = a.dataset.arg ?? ''
    switch (act) {
      case 'close': return closePanel()
      case 'tac': { const [k, v] = arg.split(':'); const t: Tactics = { ...tactics(), skills: { ...tactics().skills } }
        if (k === 'skill') { const [sp, use] = v.split('='); t.skills[sp as SpellId] = use as 'prioridade' | 'normal' | 'nunca' }
        else if (k === 'mode') t.mode = v as IdleMode
        else if (k === 'target') t.target = v as Tactics['target']
        else if (k === 'manaPotion' || k === 'repeat') t[k] = v === '1'
        else if (k === 'potion' || k === 'heal' || k === 'reserve' || k === 'retreat') t[k] = Number(v)
        st.char = { ...st.char!, tactics: t } // resposta imediata; o servidor confirma com a ficha
        openSheet('tatica')
        return send({ t: 'tactics', tactics: t }) }
      case 'beast': st.beastSel = st.beastSel === arg ? null : arg; return openSheet('bestiario')
      case 'lowfx': scene.setLowFx(arg === '1'); return openSheet('tatica')
      case 'tab': st.bagSel = null; st.slotSel = null; st.attrDraft = null; st.talentDraft = null; return openSheet(arg as typeof st.tab)
      case 'bagSel': st.bagSel = st.bagSel === arg ? null : arg; st.slotSel = null; return openSheet('mochila')
      case 'slotSel': st.slotSel = st.slotSel === arg ? null : (arg as Slot); st.bagSel = null; return openSheet('mochila')
      case 'equip': st.bagSel = null; if (st.crafted === arg) st.crafted = ''; st.kept.add(arg); return send({ t: 'equip', item: arg })
      case 'unequip': st.slotSel = null; return send({ t: 'unequip', slot: arg as Slot })
      case 'compare': st.tab = 'mochila'; st.bagSel = arg; return openSheet('mochila')
      case 'prep': return togglePrepared(arg as SpellId)
      case 'next': closePanel(); return send({ t: 'next' })
      case 'leave': closePanel(); return send({ t: 'leave' })
      case 'retreat': closePanel(false); return send({ t: 'retreat' })
      case 'patrol': closePanel(); return send({ t: 'patrol', cmd: 'start' })
      case 'story': return send({ t: 'story', choice: arg as 'tocar' | 'silenciar' })
      case 'sheet': return openSheet('mochila')
      case 'dismissPatrol': st.patrolShown = null; return closePanel()
      case 'report': return send({ t: 'report' })
      case 'coopCreate': closePanel(false); return send({ t: 'coop', cmd: 'create', region: (arg || 'cripta') as RegionId })
      case 'coopJoin': { const v = ($('joinCode') as HTMLInputElement).value; if (v.trim()) send({ t: 'coop', cmd: 'join', code: v }); return }
      case 'coopLeave': return send({ t: 'coop', cmd: 'leave' })
      case 'copy': return copyInvite()
      case 'markMode': closePanel(); st.sel.markMode = true; $('hint').hidden = false; $('hint').textContent = 'Toque numa casa para marcar para o parceiro'; return
      case 'sendChat': return sendChat()
      case 'saveName': { const v = ($('nameInput') as HTMLInputElement).value; send({ t: 'rename', name: v }); return closePanel() }
      case 'rename': return openName()
      case 'shopTab': st.shopTab = arg as 'buy' | 'sell'; return openShop()
      case 'qty': { const [id, d] = arg.split(':'); const max = st.shopTab === 'sell' ? st.char?.inventory[id] ?? 1 : 20; st.qty[id] = Math.max(1, Math.min(max, (st.qty[id] ?? 1) + Number(d))); return openShop() }
      case 'buy': return send({ t: 'buy', item: arg, qty: st.qty[arg] ?? 1 })
      case 'sell': return send({ t: 'sell', item: arg, qty: Math.min(st.qty[arg] ?? 1, st.char?.inventory[arg] ?? 0) })
      case 'huntSel': st.hunt = arg as RegionId; return openHunts()
      case 'huntBack': st.hunt = null; return openHunts()
      case 'drop': st.dropOpen = st.dropOpen === arg ? '' : arg; return openHunts()
      case 'huntGo': closePanel(false); return send({ t: 'hunt', region: arg as RegionId, party: partyPref() })
      case 'huntPatrol': closePanel(false); send({ t: 'hunt', region: arg as RegionId, party: partyPref() }); return send({ t: 'patrol', cmd: 'start' })
      case 'patrolAgain': { st.patrolShown = null; closePanel(false); const reg = (arg || regionOf()) as RegionId; send({ t: 'hunt', region: reg, party: partyPref() }); return send({ t: 'patrol', cmd: 'start' }) }
      case 'company': return openCompany()
      case 'party': setParty(arg as Party); toast(arg === 'lia' ? 'A Lia vai junto nesta saída' : 'Você vai solo nesta saída'); return openCompany()
      case 'hireAsk': st.hireAsk = true; return st.panel === 'company' ? openCompany() : interact({ kind: 'npc', npc: npcById('lia')! })
      case 'hireNo': st.hireAsk = false; return st.panel === 'company' ? openCompany() : interact({ kind: 'npc', npc: npcById('lia')! })
      case 'hireYes': return send({ t: 'hire', who: 'lia' })
      case 'coopDesafio': closePanel(false); return send({ t: 'coop', cmd: 'create', variant: 'desafio' })
      case 'coopReady': return send({ t: 'coop', cmd: 'ready', ready: !st.room?.ready[st.me] })
      case 'keep': st.kept.add(arg); if (st.crafted === arg) st.crafted = ''; toast('Na mochila: ' + ITEMS[arg].name); return st.panel === 'craft' ? openWorkshop() : st.panel === 'result' && st.room?.result ? openResult(st.room.result, st.room.region) : openSheet('mochila')
      case 'attr': { const [k, d] = arg.split(':'); return changeAttr(k, Number(d)) }
      case 'attrSave': { const a = st.attrDraft; if (a) send({ t: 'attrs', attrs: a }); return }
      case 'attrUndo': st.attrDraft = null; return openSheet('pontos')
      case 'attrReset': st.attrDraft = zeroAttrs(); return openSheet('pontos')
      case 'talent': return toggleTalent(arg)
      case 'talentSave': { const t = st.talentDraft; if (t) send({ t: 'talents', talents: t }); return }
      case 'talentUndo': st.talentDraft = null; return openSheet('pontos')
      case 'craft': return send({ t: 'craft', recipe: arg })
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

// no computador, ficha, banca e caçadas abrem num painel lateral e o herói continua visível
const SIDE_PANELS: Panel[] = ['sheet', 'shop', 'hunts', 'craft', 'company']
const sideOpen = () => !$('modal').hidden && $('modal').classList.contains('side')
function sidePanel() {
  const side = window.innerWidth >= 1000 && SIDE_PANELS.includes(st.panel) && st.mode !== 'select'
  $('modal').classList.toggle('side', side)
  document.body.classList.toggle('side-open', side)
  scene.layout()
}
function showModal(html: string, panel: Panel) {
  const m = $('modal')
  const same = st.panel === panel && !m.hidden
  const keepScroll = same ? m.querySelector('.sheet')?.scrollTop ?? 0 : 0
  st.panel = panel
  m.innerHTML = html
  m.hidden = false
  sidePanel()
  const sh = m.querySelector('.sheet')
  if (sh && same) sh.classList.add('still') // redesenho do mesmo painel: sem animar de novo
  if (sh && keepScroll) sh.scrollTop = keepScroll
}
function closePanel(markDismissed = true) {
  if (st.panel === 'result' && markDismissed && st.room) st.dismissed = st.room.battle.id
  if (st.panel === 'shop' && tut.shopIntro) {
    tut.shopIntro = false
    setTimeout(() => toast('Tutorial concluído. A vila é sua: Caçadas, Banca, Oficina e Mochila ficam na barra de baixo.'), 50)
    // logo depois da primeira caça, o sino da praça toca sozinho: começa o capítulo
    if (st.char?.chapter?.step === 'sino') { setTimeout(() => { scene.ringVillageBell(0.3); toast('O sino da praça tocou sozinho…'); renderTutorial() }, 3000) }
  }
  st.panel = null
  st.ivoIntro = false
  $('modal').hidden = true
  $('modal').innerHTML = ''
  $('modal').classList.remove('side')
  document.body.classList.remove('side-open')
  scene.layout()
  if (st.mode === 'battle') render()
  if (st.mode === 'village') villageHint()
}
const stills = (scale = 2) => { for (const s of $('modal').querySelectorAll<HTMLElement>('[data-sprite]')) s.appendChild(scene.still(s.dataset.sprite!, 'idle0', scale)) }
const sheetFoot = () => `<div class="sheet-foot"><button class="btn alt" data-act="close">Fechar</button></div>`
const closeX = `<button class="x" data-act="close" aria-label="Fechar">×</button>`

const icon = (name: string) => `<img alt="" src="${art(name)}">`
const itemRow = (id: string, qty: number, extra = '', act = '') => {
  const it = ITEMS[id]
  return `<div class="row ${it.rarity}${act ? ' tap' : ''}${st.bagSel === id ? ' picked' : ''}" ${act}>${icon('item_' + id)}<div class="grow"><b>${esc(it.name)}${qty > 1 ? ' ×' + qty : ''}</b><small>${esc(it.desc)}</small></div>${extra}</div>`
}

// diferença exata de atributos ao trocar a peça do espaço
// linhas de atributos que mudam (mesma conta da ficha, da loja, da oficina e do combate)
function statRows(c: Character, now: Stats, next: Stats): [string, number, number][] {
  const res = CLASSES[c.classe]?.res ?? 'Mana'
  const rows: [string, number, number][] = [['Vida', now.hpMax, next.hpMax], [res, now.mpMax, next.mpMax], ['Ataque', now.atk, next.atk], ['Defesa', now.def, next.def], ['Potência', now.pot, next.pot], ['Resistência à teia', now.webResist, next.webResist], [res + ' do anel', now.ringMana, next.ringMana], ['Escudo de escolta', now.allyGuard, next.allyGuard]]
  return rows.filter(([, a, b]) => a !== b)
}
const cmpRow = ([n, a, b]: [string, number, number]) => `<div class="cmp"><span>${esc(n)}</span><span>${a} → <b>${b}</b></span><em class="${b > a ? 'up' : 'down'}">${b > a ? '+' : ''}${b - a}</em></div>`
// diferença exata ao trocar a peça do espaço, com Equipar / Guardar
function diffHtml(c: Character, itemId: string, keep = true) {
  const it = ITEMS[itemId]
  if (!it.slot) return ''
  if (!canEquip(c.classe, itemId)) return `<div class="compare"><p class="warn">${esc(it.name)} não serve para ${CLASSES[c.classe].name.toLowerCase()}: ${esc((it.classes ?? []).map((k) => CLASSES[k].name).join(', '))}.</p></div>`
  const now = effectiveStats(c)
  const next = statsWith(c, { ...c.equipment, [it.slot]: itemId })
  const changed = statRows(c, now, next)
  const cur = c.equipment[it.slot]
  if (cur === itemId) return `<div class="compare"><p>Equipado.</p></div>`
  return `<div class="compare"><div class="cmp-head"><span>${cur ? `${icon('item_' + cur)} Equipado: <b>${esc(ITEMS[cur].name)}</b>` : `Espaço de ${SLOT_NAMES[it.slot].toLowerCase()} vazio`}</span></div>
    ${changed.length ? changed.map(cmpRow).join('') : '<p>Mesmos atributos.</p>'}
    <div class="btns"><button class="btn" data-act="equip" data-arg="${itemId}">Equipar${cur ? ' (o atual volta para a mochila)' : ''}</button>${keep ? `<button class="btn alt" data-act="keep" data-arg="${itemId}">Guardar</button>` : ''}</div></div>`
}

function openSheet(tab: typeof st.tab) {
  st.tab = tab
  const c = st.char
  if (!c) return
  const es = effectiveStats(c)
  const inBattle = st.mode === 'battle' && st.room?.battle.status === 'active'
  const free = attrPointsAt(c.level) - ATTRS.reduce((a, k) => a + (c.attrs?.[k] ?? 0), 0) + talentPointsAt(c.level) - (c.talents?.length ?? 0)
  const tabs = `<div class="tabs">${(['ficha', 'mochila', 'grimorio', 'pontos', 'tatica', 'bestiario'] as const).map((t) => `<button data-act="tab" data-arg="${t}" class="${t === tab ? 'on' : ''}">${{ ficha: 'Ficha', mochila: 'Mochila', grimorio: c.classe === 'mago' ? 'Grimório' : 'Habilidades', pontos: 'Pontos' + (free > 0 ? ` <em class="dot">${free}</em>` : ''), tatica: 'Tática', bestiario: 'Bestiário' }[t]}</button>`).join('')}</div>`
  let body = ''
  if (tab === 'ficha') {
    const camp = st.room?.hostId === st.me ? st.room?.campaign.choices.sino : undefined
    const spells = [...c.prepared.map((s) => SPELLS[s].name), SPELLS[CLASSES[c.classe].basic].name]
    body = `
      <div class="row">${icon(portraitName(c.classe, c.look))}<div class="grow"><b>${esc(c.name)}</b><small>${CLASSES[c.classe].name} · Nível ${c.level} · ${c.gold} de ouro</small><div class="xpbar"><i style="width:${(100 * c.xp) / xpToNext(c.level)}%"></i></div><small>${c.xp} / ${xpToNext(c.level)} XP</small></div><button class="btn alt" data-act="rename">Renomear</button></div>
      <h3>Atributos (com equipamento)</h3>
      <div class="stats">
        <div class="stat"><small>Vida</small><b>${es.hpMax}<em>${es.hpMax > c.hpMax ? '(+' + (es.hpMax - c.hpMax) + ')' : ''}</em></b></div>
        <div class="stat"><small>${CLASSES[c.classe].res}</small><b>${es.mpMax}<em>${es.mpMax > c.mpMax ? '(+' + (es.mpMax - c.mpMax) + ')' : ''}</em></b></div>
        <div class="stat"><small>Ataque</small><b>${es.atk}<em>${es.atk > c.atk ? '(+' + (es.atk - c.atk) + ')' : ''}</em></b></div>
        <div class="stat"><small>Defesa</small><b>${es.def}<em>${es.def > c.def ? '(+' + (es.def - c.def) + ')' : ''}</em></b></div>
        <div class="stat"><small>Movimento</small><b>${es.mov} casas</b></div>
        <div class="stat"><small>Potência</small><b>${es.pot}</b></div>
      </div>
      <p class="muted">${esc(CLASSES[c.classe].role)} · ${esc(CLASSES[c.classe].desc)}</p>
      ${(c.talents ?? []).length ? `<h3>Talentos</h3><p>${(c.talents ?? []).map((t) => esc(TALENT_BY_ID[t]?.name ?? t)).join(' · ')}</p>` : ''}
      <h3>Patrulha</h3><p>${esc(CLASSES[c.classe].patrol)}</p>
      <h3>${c.classe === 'mago' ? 'Magias em uso' : 'Habilidades em uso'}</h3><p>${spells.map(esc).join(' · ')}</p>
      <h3>Equipamento</h3><div class="slots mini">${SLOTS.map((s) => { const id = c.equipment[s]; return `<div class="slot">${id ? icon('item_' + id) : '<span class="empty"></span>'}<small>${SLOT_NAMES[s]}</small></div>` }).join('')}</div>
      <h3>Regiões</h3>
      ${REGION_ORDER.filter((r) => c.regions.includes(r)).map((r) => `<div class="row"><div class="grow"><b>${esc(REGIONS[r].name)}${c.chapter?.pistas.includes(r) ? ' <span class="tag eq">pista</span>' : ''}</b><small>${levelsLabel(REGIONS[r].levels)} · ${c.regions.includes(patrolKey(r)) ? 'vencida · patrulha liberada' : 'ainda não vencida'}</small></div></div>`).join('')}
      ${camp ? `<h3>Campanha</h3><p>O sino da cripta foi ${camp === 'tocar' ? 'tocado' : 'silenciado'}.</p>` : ''}
      <div class="btns"><button class="btn alt" data-act="report">Último resultado</button></div>`
  } else if (tab === 'mochila') {
    const slots = SLOTS.map((s) => {
      const id = c.equipment[s]
      return `<button class="slot ${st.slotSel === s ? 'on' : ''}" data-act="slotSel" data-arg="${s}">${id ? icon('item_' + id) : '<span class="empty"></span>'}<small>${SLOT_NAMES[s]}</small><b>${id ? esc(ITEMS[id].name) : 'vazio'}</b></button>`
    }).join('')
    const sel = st.slotSel && c.equipment[st.slotSel] ? c.equipment[st.slotSel]! : null
    const slotInfo = sel ? `<div class="compare">${itemRow(sel, 1)}<div class="btns"><button class="btn alt" data-act="unequip" data-arg="${st.slotSel}">Tirar e guardar na mochila</button></div></div>` : ''
    const inv = Object.entries(c.inventory).filter(([, q]) => q > 0)
    const equipables = inv.filter(([id]) => ITEMS[id]?.slot)
    const rest = inv.filter(([id]) => !ITEMS[id]?.slot)
    body = `<div class="slots">${slots}</div>${slotInfo}
      <h3>Mochila</h3>
      ${equipables.length ? equipables.map(([id, q]) => itemRow(id, q, `<span class="tag${canEquip(c.classe, id) ? '' : ' lock'}">${canEquip(c.classe, id) ? SLOT_NAMES[ITEMS[id].slot!] : 'outra classe'}</span>`, `data-act="bagSel" data-arg="${id}"`) + (st.bagSel === id ? diffHtml(c, id, false) : '')).join('') : '<p>Nenhum equipamento sobrando. Caçadas, a banca da Odete e a oficina têm peças novas.</p>'}
      ${rest.map(([id, q]) => itemRow(id, q, ITEMS[id].kind === 'potion' ? '<span class="tag eq">combate</span>' : '')).join('')}
      ${inBattle ? '<p>Em combate: equipamentos só trocam fora da batalha.</p>' : ''}`
  } else if (tab === 'pontos') {
    body = pointsHtml(c, inBattle)
  } else if (tab === 'tatica') {
    body = tacticsHtml(c)
  } else if (tab === 'bestiario') {
    body = bestiaryHtml(c)
  } else {
    const basic = SPELLS[CLASSES[c.classe].basic]
    body = `<p>Escolha até ${PREPARED_SLOTS} habilidades. As preparadas entram na próxima caçada; ${esc(basic.name)} (${esc(basic.verb)}) está sempre disponível.</p>
      ${CLASSES[c.classe].spells.map((id) => {
        const s = SPELLS[id]
        const learned = c.learned.includes(id)
        const prep = c.prepared.includes(id)
        return `<div class="row ${prep ? 'epico' : ''}">${icon(s.icon)}<div class="grow"><b>${esc(s.verb)} · ${esc(s.name)}${prep ? '<span class="tag">preparada</span>' : ''}</b><small>${learned ? `${s.cost} de ${CLASSES[c.classe].res.toLowerCase()} · alcance ${s.target === 'self' ? 'você' : s.range} · ${esc(s.desc)}` : 'Aprendida na primeira vitória na Cripta do Sino'}</small></div>${learned ? `<button class="btn ${prep ? 'alt' : ''}" data-act="prep" data-arg="${id}">${prep ? 'Remover' : 'Preparar'}</button>` : ''}</div>`
      }).join('')}
      ${inBattle ? '<p>Você está em combate: a troca vale na próxima caçada.</p>' : ''}`
  }
  showModal(`<div class="sheet">${closeX}<h2>${esc(c.name)}</h2>${tabs}${body}${sheetFoot()}</div>`, 'sheet')
  if (tab === 'bestiario') stills(2)
}

// ------------------------------------------------------------------ tática do modo ocioso
const pct = (v: number) => (v ? Math.round(v * 100) + '%' : 'nunca')
function seg(key: string, cur: string | number | boolean, opts: [string | number | boolean, string][]) {
  return `<div class="seg">${opts.map(([v, label]) => { const val = typeof v === 'boolean' ? (v ? '1' : '0') : String(v); return `<button data-act="tac" data-arg="${key}:${val}" class="${v === cur ? 'on' : ''}">${esc(label)}</button>` }).join('')}</div>`
}
function tacticsHtml(c: Character) {
  const t = sanitizeTactics(c.tactics)
  const desc: Record<IdleMode, string> = {
    manual: 'Você joga todos os turnos. A IA só age se você ficar ausente.',
    semi: 'Durante uma caçada, “Lutar por mim” entrega os turnos à IA até o fim dela. Você assume quando quiser.',
    auto: 'Patrulha: depois de vencer a região uma vez, o herói luta sozinho e pode repetir as caçadas.',
  }
  const healer = c.classe === 'clerigo'
  const pool = [...c.prepared]
  const lowFx = localStorage.getItem('mds-lowfx') === '1'
  return `<p class="muted">A tática vale para o semiautomático, para a patrulha e para quando você fica ausente.</p>
    <h3>Modo</h3>${seg('mode', t.mode, (['manual', 'semi', 'auto'] as const).map((m) => [m, MODE_NAMES[m]]))}<p class="muted">${esc(desc[t.mode])}</p>
    <h3>Alvo preferido</h3>${seg('target', t.target, (Object.keys(TARGET_NAMES) as Tactics['target'][]).map((k) => [k, TARGET_NAMES[k]]))}
    <h3>Poção de Vida abaixo de</h3>${seg('potion', t.potion, [[0, 'nunca'], [0.25, '25%'], [0.35, '35%'], [0.5, '50%'], [0.65, '65%']])}
    <h3>Poção de ${esc(CLASSES[c.classe].res)} quando faltar</h3>${seg('manaPotion', t.manaPotion, [[true, 'usar'], [false, 'guardar']])}
    ${healer ? `<h3>Curar aliados abaixo de</h3>${seg('heal', t.heal, [[0.4, '40%'], [0.6, '60%'], [0.8, '80%']])}` : ''}
    <h3>Reservar ${esc(CLASSES[c.classe].res.toLowerCase())}</h3>${seg('reserve', t.reserve, [[0, 'não'], [0.2, '20%'], [0.4, '40%']])}<p class="muted">Habilidades só gastam acima da reserva${healer ? '; curas e escudos ignoram a reserva' : ''}.</p>
    <h3>Recuar com vida abaixo de</h3>${seg('retreat', t.retreat, [[0, 'nunca'], [0.15, '15%'], [0.25, '25%'], [0.35, '35%']])}<p class="muted">Só recua quando não tem mais Poção de Vida. Vale no modo solo.</p>
    <h3>Patrulha repete as caçadas</h3>${seg('repeat', t.repeat, [[true, 'repetir'], [false, 'só uma']])}
    <h3>Habilidades preparadas</h3>
    ${pool.length ? pool.map((sp) => `<div class="row">${icon(SPELLS[sp].icon)}<div class="grow"><b>${esc(SPELLS[sp].name)}</b><small>${SPELLS[sp].cost} de ${esc(CLASSES[c.classe].res.toLowerCase())}</small></div>${seg('skill', `${sp}=${t.skills[sp] ?? 'normal'}`, [[`${sp}=prioridade`, 'Prioridade'], [`${sp}=normal`, 'Normal'], [`${sp}=nunca`, 'Nunca']])}</div>`).join('') : '<p>Nenhuma habilidade preparada.</p>'}
    <h3>Efeitos visuais</h3><div class="seg"><button data-act="lowfx" data-arg="0" class="${lowFx ? '' : 'on'}">Completos</button><button data-act="lowfx" data-arg="1" class="${lowFx ? 'on' : ''}">Reduzidos</button></div><p class="muted">Reduzidos: sem raios de luz e com menos partículas (aparelhos mais fracos).</p>`
}

// ------------------------------------------------------------------ bestiário: abre conforme as derrotas
function bestiaryHtml(c: Character) {
  const kills = c.bestiary ?? {}
  const groups = bestiaryGroups()
  const total = groups.reduce((a, g) => a + g.ids.length, 0)
  const seen = groups.reduce((a, g) => a + g.ids.filter((id) => (kills[id] ?? 0) > 0).length, 0)
  const later = ZONES.filter((z) => !z.ready)
  return `<p class="muted">${seen} de ${total} criaturas registradas. Derrote ${BESTIARY_STEPS[0]}× para revelar, ${BESTIARY_STEPS[1]}× para ver atributos e resistências e ${BESTIARY_STEPS[2]}× para ver o que deixam cair.</p>
    ${groups.map((g) => `<h3>${esc(g.name)}</h3><div class="beasts">${g.ids.map((id) => beastCard(id, kills[id] ?? 0)).join('')}</div>`).join('')}
    ${later.length ? `<h3>Em preparação</h3><p class="muted">${later.map((z) => esc(z.name) + ' (' + levelsLabel(z.levels) + ')').join(' · ')}</p>` : ''}`
}
function beastCard(id: string, n: number) {
  const m = ENEMIES[id]
  const kind = m.boss ? 'Chefe' : m.elite ? 'Elite' : 'Criatura'
  if (!n) return `<div class="beast locked"><span class="sil" data-sprite="${m.sprite}"></span><b>???</b><small>${kind}${m.level ? ' · nível ' + m.level : ''}</small></div>`
  const open = st.beastSel === id
  const res = Object.entries(m.res ?? {}) as [keyof typeof ELEMENT_NAMES, number][]
  const weak = res.filter(([, v]) => v > 1).map(([k]) => ELEMENT_NAMES[k])
  const strong = res.filter(([, v]) => v < 1).map(([k]) => ELEMENT_NAMES[k])
  const stats = m.role ? (() => { const r = ROLES[m.role]; return `papel ${esc(m.role)} · vida ×${r.hp} · ataque ×${r.atk} (escala com o nível da arena)` })() : `vida ${m.hp} · ataque ${m.atk} · defesa ${m.def} · movimento ${m.mov}`
  const more = open ? `<div class="beast-more">
      <p>${esc(m.hint)}</p>
      ${m.abilities?.length ? `<p><b>Habilidades:</b> ${m.abilities.map(esc).join(' · ')}</p>` : `<p><b>Golpe:</b> ${esc(SPELLS[m.attack].name)}</p>`}
      ${n >= BESTIARY_STEPS[1] ? `<p><b>Atributos:</b> ${stats}</p><p><b>Fraco a:</b> ${weak.join(', ') || '—'} · <b>Resiste:</b> ${strong.join(', ') || '—'}</p>` : `<p class="muted">Derrote mais ${BESTIARY_STEPS[1] - n}× para ver atributos e resistências.</p>`}
      ${n >= BESTIARY_STEPS[2] ? `<p><b>Deixa cair:</b> ${m.drops.map((d) => esc(ITEMS[d.item]?.name ?? d.item) + ' ' + Math.round(d.chance * 100) + '%').join(' · ') || '—'}</p>` : `<p class="muted">Derrote mais ${BESTIARY_STEPS[2] - n}× para ver o que deixa cair.</p>`}
    </div>` : ''
  return `<div class="beast tap ${m.boss ? 'boss' : m.elite ? 'elite' : ''} ${open ? 'on' : ''}" data-act="beast" data-arg="${id}"><span data-sprite="${m.sprite}"></span><b>${esc(m.name)}</b><small>${kind}${m.level ? ' · nível ' + m.level : ''} · ${n}×</small>${more}</div>`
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

// ------------------------------------------------------------------ pontos de atributo e talentos
const zeroAttrs = (): Attrs => ({ poder: 0, vigor: 0, espirito: 0 })
// desenho pequeno de área: antes e depois do talento
function miniArea(r: number, shape: 'cross' | 'square' | 'diamond', label: string) {
  const n = 2 * r + 1, size = Math.max(n, 5), o = Math.floor(size / 2)
  let cells = ''
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const dx = x - o, dy = y - o
    const on = shape === 'square' ? Math.abs(dx) <= r && Math.abs(dy) <= r : shape === 'cross' ? (dx === 0 || dy === 0) && Math.abs(dx) + Math.abs(dy) <= r : Math.abs(dx) + Math.abs(dy) <= r
    cells += `<i class="${on ? 'on' : ''}${dx === 0 && dy === 0 ? ' c' : ''}"></i>`
  }
  return `<span class="mini"><span class="grid" style="grid-template-columns:repeat(${size},7px)">${cells}</span><small>${label}</small></span>`
}
const TALENT_AREA: Record<string, string> = {
  mago_tempestade_ampla: miniArea(1, 'cross', '5 casas') + '→' + miniArea(1, 'square', '9 casas'),
  cle_selo_amplo: miniArea(1, 'cross', '5 casas') + '→' + miniArea(2, 'diamond', '13 casas'),
  pal_provocacao_longa: miniArea(2, 'diamond', '2 casas') + '→' + miniArea(3, 'diamond', '3 casas'),
  arq_pes_leves: miniArea(2, 'diamond', 'salto 2') + '→' + miniArea(3, 'diamond', 'salto 3'),
}
function pointsHtml(c: Character, inBattle: boolean) {
  const total = attrPointsAt(c.level)
  const saved = { ...zeroAttrs(), ...(c.attrs ?? {}) }
  const draft = st.attrDraft ?? saved
  const used = ATTRS.reduce((a, k) => a + draft[k], 0)
  const dirty = ATTRS.some((k) => draft[k] !== saved[k])
  const now = effectiveStats(c)
  const next = statsWith(c, c.equipment, draft)
  const changed = statRows(c, now, next)
  const dis = inBattle ? 'disabled' : ''
  const attrRows = ATTRS.map((k) => `<div class="row attr"><div class="grow"><b>${ATTR_INFO[k].name} <span class="price">${draft[k]}</span></b><small>${esc(attrDesc(k, c.classe))}</small></div>
    <span class="qty"><button data-act="attr" data-arg="${k}:-1" aria-label="tirar ponto de ${ATTR_INFO[k].name}" ${dis || (draft[k] ? '' : 'disabled')}>−</button><b>${draft[k]}</b><button data-act="attr" data-arg="${k}:1" aria-label="pôr ponto em ${ATTR_INFO[k].name}" ${dis || (used < total ? '' : 'disabled')}>+</button></span></div>`).join('')
  const tp = talentPointsAt(c.level)
  const tdraft = st.talentDraft ?? c.talents ?? []
  const tdirty = tdraft.join() !== (c.talents ?? []).join()
  const tiers = TALENT_TIERS.map((tier) => {
    const opts = TALENTS.filter((t) => t.classe === c.classe && t.tier === tier)
    const locked = c.level < tier
    return `<h4>Nível ${tier}${locked ? ' · <span class="muted">bloqueado</span>' : ''}</h4>${opts.map((t) => { const on = tdraft.includes(t.id); return `<button class="row talent ${on ? 'on' : ''}${locked ? ' locked' : ''}" data-act="talent" data-arg="${t.id}" ${locked || inBattle ? 'disabled' : ''} aria-pressed="${on}"><div class="grow"><b>${esc(t.name)}${on ? ' <span class="tag eq">escolhido</span>' : ''}</b><small>${esc(t.desc)}</small>${TALENT_AREA[t.id] ? `<span class="areas">${TALENT_AREA[t.id]}</span>` : ''}</div></button>` }).join('')}`
  }).join('')
  return `${inBattle ? '<p class="warn">Em combate: pontos e talentos se distribuem na vila.</p>' : ''}
    <h3>Atributos · ${used}/${total} pontos${total - used > 0 ? ` · <b>${total - used} livre${total - used > 1 ? 's' : ''}</b>` : ''}</h3>
    <p class="muted">1 ponto por nível depois do 1º. Na vila você redistribui à vontade, sem custo.</p>
    ${attrRows}
    <div class="compare"><div class="cmp-head"><span>${dirty ? 'Se confirmar:' : 'Atributos atuais (com equipamento)'}</span></div>
      ${dirty ? (changed.length ? changed.map(cmpRow).join('') : '<p>Mesmos valores.</p>') : `<div class="cmp"><span>Vida</span><span><b>${now.hpMax}</b></span></div><div class="cmp"><span>${CLASSES[c.classe].res}</span><span><b>${now.mpMax}</b></span></div><div class="cmp"><span>Ataque</span><span><b>${now.atk}</b></span></div><div class="cmp"><span>Potência</span><span><b>${now.pot}</b></span></div>`}
      <div class="btns"><button class="btn" data-act="attrSave" ${dirty && !inBattle ? '' : 'disabled'}>Confirmar pontos</button><button class="btn alt" data-act="attrUndo" ${dirty ? '' : 'disabled'}>Desfazer</button><button class="btn alt" data-act="attrReset" ${used && !inBattle ? '' : 'disabled'}>Redistribuir tudo</button></div></div>
    <h3>Talentos · ${tdraft.length}/${tp}</h3>
    <p class="muted">1 ponto de talento nos níveis 10, 20 e 30: um talento por faixa. Troque quando quiser na vila.</p>
    ${tiers}
    <div class="btns"><button class="btn" data-act="talentSave" ${tdirty && !inBattle ? '' : 'disabled'}>Confirmar talentos</button>${tdirty ? '<button class="btn alt" data-act="talentUndo">Desfazer</button>' : ''}</div>`
}
function attrDesc(k: keyof Attrs, classe: Character["classe"]): string {
  const d = ATTR_INFO[k].desc
  if (k === 'espirito') return d.replace('do recurso da classe', 'de ' + CLASSES[classe].res.toLowerCase())
  if (k === 'vigor') return classe === 'paladino' ? '+6 de Vida máxima.' : '+4 de Vida máxima.'
  return d
}
function changeAttr(k: string, d: number) {
  const c = st.char!
  const draft = { ...zeroAttrs(), ...(st.attrDraft ?? c.attrs ?? {}) }
  const key = k as keyof Attrs
  const used = ATTRS.reduce((a, x) => a + draft[x], 0)
  if (d > 0 && used >= attrPointsAt(c.level)) return toast('Sem pontos livres. Tire de outro atributo para redistribuir.', true)
  draft[key] = Math.max(0, draft[key] + d)
  st.attrDraft = draft
  openSheet('pontos')
}
function toggleTalent(id: string) {
  const c = st.char!
  const t = TALENT_BY_ID[id]
  let list = [...(st.talentDraft ?? c.talents ?? [])]
  if (list.includes(id)) list = list.filter((x) => x !== id)
  else {
    list = list.filter((x) => TALENT_BY_ID[x]?.tier !== t.tier)
    if (list.length >= talentPointsAt(c.level)) return toast(`Você tem ${talentPointsAt(c.level)} ponto(s) de talento`, true)
    list.push(id)
  }
  st.talentDraft = list
  openSheet('pontos')
}

// ------------------------------------------------------------------ oficina do Ivo
function openWorkshop(talk = false) {
  const c = st.char
  if (!c) return
  const cp = c.chapter
  let line = 'Traga materiais das caçadas que eu forjo. Cada receita mostra o que falta e onde encontrar.'
  if (cp && !c.tutorial) {
    if ((cp.step === 'oficina' && talk) || st.ivoIntro) {
      if (!st.ivoIntro) send({ t: 'chapter', step: 'ivo' })
      st.ivoIntro = true
      line = 'Um sino rachado ao meio… é a marca da velha Fundição. Procure a mesma marca nas quatro regiões: no sino da Cripta, no casulo do Bosque, na investida do golem da Mina e na Lâmina do Vigia, nas Ruínas.'
    } else if (cp.step === 'sino') line = 'O sino tocou sozinho? Fale com a Lia primeiro: ela estava na praça.'
    else if (cp.step === 'pistas') line = `Pistas da marca: ${cp.pistas.length} de 4 (${PISTA_REGIONS.map((r) => (cp.pistas.includes(r) ? '✓ ' : '') + REGIONS[r].name).join(', ')}). O objetivo de cada região aparece no canto do tabuleiro.`
    else if (cp.step === 'fundicao') line = 'A marca vem da Fundição do Sino Partido. O portão já leva até lá: dois encontros curtos e o chefe.'
    else if (cp.step === 'fim') line = 'O sino da praça foi refundido com o bronze do Sino Partido. E a receita do Badalo ficou com você.'
  }
  const fitsR = (r: typeof RECIPES[number]) => !ITEMS[r.result].slot || canEquip(c.classe, r.result)
  const known = RECIPES.filter((r) => r.known || c.recipes?.includes(r.id))
  const recipes = [...known.filter(fitsR), ...known.filter((r) => !fitsR(r))] // as da própria classe primeiro
  const locked = RECIPES.filter((r) => !r.known && !c.recipes?.includes(r.id))
  const made = st.crafted && (c.inventory[st.crafted] ?? 0) > 0 && !st.kept.has(st.crafted) ? `<div class="coachbox"><p><b>Pronta:</b> ${esc(ITEMS[st.crafted].name)} já está na mochila.</p></div>${diffHtml(c, st.crafted)}` : ''
  const card = (r: typeof RECIPES[number]) => {
    const it = ITEMS[r.result]
    const missing = Object.entries(r.mats).filter(([id, q]) => (c.inventory[id] ?? 0) < q)
    const poor = c.gold < r.gold
    const fits = !it.slot || canEquip(c.classe, r.result)
    const cmp = it.slot && fits ? statRows(c, effectiveStats(c), statsWith(c, { ...c.equipment, [it.slot]: r.result })) : []
    const mats = Object.entries(r.mats).map(([id, q]) => {
      const have = c.inventory[id] ?? 0
      const src = sourcesOf(id).slice(0, 2).map((x) => `${REGIONS[x.region].name} · ${x.from} ${x.chance >= 1 ? '(sempre)' : Math.round(x.chance * 100) + '%'}`).join('; ')
      return `<div class="mat ${have >= q ? 'ok' : 'miss'}">${icon('item_' + id)}<span class="grow"><b>${esc(ITEMS[id].name)}</b> <em>${have}/${q}</em><small>${have >= q ? 'você tem o suficiente' : 'onde achar: ' + esc(src || 'banca')}</small></span></div>`
    }).join('')
    return `<div class="recipe ${it.rarity}">${itemRow(r.result, 1, fits ? '' : '<span class="tag lock">outra classe</span>')}
      ${cmp.length ? `<div class="cmp-mini">vs. equipado: ${cmp.map(([n, a, b]) => `<span class="${b > a ? 'up' : 'down'}">${b > a ? '+' : ''}${b - a} ${esc(n)}</span>`).join(' ')}</div>` : ''}
      ${r.note ? `<small class="muted">${esc(r.note)}</small>` : ''}
      <div class="mats">${mats}<div class="mat ${poor ? 'miss' : 'ok'}">${icon('item_ouro')}<span class="grow"><b>Ouro</b> <em>${c.gold}/${r.gold}</em></span></div></div>
      <div class="btns"><button class="btn" data-act="craft" data-arg="${r.id}" ${missing.length || poor ? 'disabled' : ''}>Forjar · ${r.gold} ouro</button>${missing.length ? `<small class="warn">falta: ${missing.map(([id, q]) => `${q - (c.inventory[id] ?? 0)} ${esc(ITEMS[id].name)}`).join(', ')}</small>` : ''}</div></div>`
  }
  showModal(`<div class="sheet shop craft">${closeX}<div class="npc-head"><span data-sprite="smith"></span><div><h2>Oficina do Ivo</h2><p>“${esc(line)}”</p></div></div>
    ${made}<div class="purse">${icon('item_ouro')} <b>${c.gold}</b> de ouro</div>
    <h3>Receitas</h3>${recipes.map(card).join('')}
    ${locked.length ? `<h3>A descobrir</h3>${locked.map((r) => `<div class="row locked">${icon('item_' + r.result)}<div class="grow"><b>${esc(ITEMS[r.result].name)}</b><small>${esc(r.note ?? '')}</small></div></div>`).join('')}` : ''}
    ${sheetFoot()}</div>`, 'craft')
  stills()
}

// ------------------------------------------------------------------ companhia (solo, Lia ou amigos)
function liaOffer() {
  const c = st.char
  if (!c) return ''
  if (c.tutorial) return '<div class="offer"><p class="muted">Depois da primeira caça você pode contratar a Lia como companheira.</p></div>'
  const ls = liaStats(c.level)
  const what = `Guerreira nível ${c.level}: ${ls.hp} de vida, ataque ${ls.atk}, defesa ${ls.def}. Vai na frente, segura a passagem e ergue um escudo em quem estiver ferido ao lado dela.`
  if (c.hired?.includes('lia')) return `<div class="offer"><p><span class="tag eq">contratada</span> ${esc(what)}</p><p class="muted">Você escolhe a cada saída: no quadro de caçadas, em Companhia.</p></div>`
  const after = c.gold - LIA_PRICE
  if (st.hireAsk) return `<div class="offer ask"><p><b>Confirmar contratação da Lia</b></p><p>Pagamento único de <b>${LIA_PRICE} de ouro</b>: saldo ${c.gold} → <b>${after}</b>. Depois disso ela pode ir junto em qualquer caçada, sem custo, quando você escolher.</p>
    <div class="btns"><button class="btn" data-act="hireYes">Confirmar · −${LIA_PRICE} ouro</button><button class="btn alt" data-act="hireNo">Voltar</button></div></div>`
  return `<div class="offer"><p><b>Contratar a Lia</b> · ${LIA_PRICE} de ouro, uma vez.</p><p>${esc(what)}</p><p class="muted">Ela fica com uma parte da glória, não do saque: XP e ouro continuam seus. Você decide a cada saída se ela vai.</p>
    <div class="btns"><button class="btn" data-act="hireAsk" ${after < 0 ? 'disabled' : ''}>Contratar · ${LIA_PRICE} ouro</button>${after < 0 ? `<small class="warn">faltam ${-after} de ouro</small>` : `<small>saldo depois: ${after}</small>`}</div></div>`
}
function partyChips(r: RegionId) {
  const c = st.char!
  const m = MAPS[REGIONS[r].map]
  const lia = partyPref() === 'lia' ? liaUnit(m.ally[0], m.ally[1], c.level) : null
  const me = `<span class="member"><span data-sprite="${heroSprite(c)}"></span><b>${esc(c.name)}</b><small>${CLASSES[c.classe].name} · nv. ${c.level}</small></span>`
  return `<div class="party">${me}${lia ? `<span class="member"><span data-sprite="warrior"></span><b>Lia</b><small>Guerreira · nv. ${lia.level}</small></span>` : ''}</div>`
}
function openCompany() {
  const c = st.char
  if (!c) return
  const r = st.hunt ?? 'cripta'
  const pref = partyPref()
  const tutor = !!c.tutorial
  const hired = !!c.hired?.includes('lia')
  const opt = (id: string, title: string, body: string, btn: string, on: boolean, extra = '') => `<div class="row choice-row ${on ? 'on' : ''}"><div class="grow"><b>${title}${on ? ' <span class="tag eq">escolhida</span>' : ''}</b><small>${body}</small>${extra}</div>${btn}</div>`
  const html = `<h2>Companhia</h2><p>Para ${esc(REGIONS[r].name)}. A escolha vale para esta saída e fica lembrada para a próxima.</p>
    ${opt('solo', 'Solo', 'Você sozinho. Toda classe vence a primeira Cripta e cada região no nível indicado sozinha.', `<button class="btn ${pref === 'solo' ? 'alt' : ''}" data-act="party" data-arg="solo">${pref === 'solo' ? 'Escolhida' : 'Ir solo'}</button>`, pref === 'solo')}
    ${opt('lia', 'Lia, a guerreira', tutor ? 'Disponível depois da primeira caça.' : hired ? 'Contratada. Ela segura a linha de frente e protege quem estiver ferido ao lado dela.' : `Contratação única de ${LIA_PRICE} de ouro; depois, escolha a cada saída.`,
      hired ? `<button class="btn ${pref === 'lia' ? 'alt' : ''}" data-act="party" data-arg="lia">${pref === 'lia' ? 'Escolhida' : 'Levar a Lia'}</button>` : '', pref === 'lia', hired || tutor ? '' : liaOffer())}
    ${opt('amigos', 'Amigos (até 4 jogadores)', st.coop ? 'Sala por código: cada um entra com a própria ficha, itens e recompensas. Mostra classe e “Pronto” de cada um antes de começar.' : '<span class="tag lock">só no servidor</span> Esta prévia roda offline no navegador. Para jogar com amigos, rode o jogo com o servidor (npm run dev) e abra pelo endereço da rede.',
      st.coop && !tutor ? `<button class="btn" data-act="coopCreate" data-arg="${r}">Criar sala</button>` : '', false,
      st.coop && !tutor ? `<div class="inrow" style="margin-top:8px"><input id="joinCode" maxlength="6" placeholder="Código da sala" autocapitalize="characters"><button class="btn alt" data-act="coopJoin">Entrar</button></div>` : '')}
    <div class="btns"><button class="btn big" data-act="huntSel" data-arg="${r}">Voltar à caçada</button></div>`
  showModal(`<div class="sheet hunts">${closeX}${html}</div>`, 'company')
}

// ------------------------------------------------------------------ banca da Odete
function openShop() {
  const c = st.char
  if (!c) return
  const tabs = `<div class="tabs"><button data-act="shopTab" data-arg="buy" class="${st.shopTab === 'buy' ? 'on' : ''}">Comprar</button><button data-act="shopTab" data-arg="sell" class="${st.shopTab === 'sell' ? 'on' : ''}">Vender</button></div>`
  const stepper = (id: string, max: number) => `<span class="qty"><button data-act="qty" data-arg="${id}:-1" aria-label="menos">−</button><b>${Math.min(st.qty[id] ?? 1, max)}</b><button data-act="qty" data-arg="${id}:1" aria-label="mais">+</button></span>`
  // tutorial: a visita conclui o início; comprar ou vender fica a critério do jogador
  if (tutStep() === 'odete') { tut.shopIntro = true; st.shopTab = 'buy'; st.char!.tutorial = null; send({ t: 'tutorial', step: 'fim' }); renderTutorial() }
  const intro = tut.shopIntro ? `<div class="coachbox"><p><b>Odete:</b> “Primeira caça, é? Em <b>Comprar</b> estão os suprimentos; em <b>Vender</b> eu fico com o que você trouxe da Cripta. Uma Poção de Vida sai por ${ITEMS.pocao_vida.price} de ouro, cabe no que você ganhou.”</p></div>` : ''
  let body = ''
  if (st.shopTab === 'buy') {
    // na apresentação da Odete, a Poção de Vida vem primeiro
    // peças da própria classe primeiro; as de outras classes ficam no fim, marcadas
    const fits = (id: string) => !ITEMS[id].slot || canEquip(c.classe, id)
    const base = [...SHOP_ITEMS.filter(fits), ...SHOP_ITEMS.filter((i) => !fits(i))]
    const order = tut.shopIntro ? ['pocao_vida', ...base.filter((i) => i !== 'pocao_vida')] : base
    body = order.map((id) => {
      const it = ITEMS[id]
      const q = st.qty[id] ?? 1
      const cost = it.price * q
      const after = c.gold - cost
      const have = c.inventory[id] ?? 0
      const cmp = it.slot && !fits(id) ? `<small class="warn">só para ${esc((it.classes ?? []).map((k) => CLASSES[k].name).join(', '))}</small>` : it.slot ? (() => { const now = effectiveStats(c), nx = statsWith(c, { ...c.equipment, [it.slot!]: id }); const d = [['ATQ', nx.atk - now.atk], ['DEF', nx.def - now.def], ['Vida', nx.hpMax - now.hpMax], ['Mana', nx.mpMax - now.mpMax]].filter(([, v]) => v !== 0); return d.length ? `<small class="${(d[0][1] as number) > 0 ? 'up' : 'down'}">vs. equipado: ${d.map(([n, v]) => `${(v as number) > 0 ? '+' : ''}${v} ${n}`).join(', ')}</small>` : '<small>igual ao equipado</small>' })() : ''
      return `<div class="row shop ${it.rarity}${tut.shopIntro && id === 'pocao_vida' && after >= 0 ? ' pick' : ''}">${icon('item_' + id)}<div class="grow"><b>${esc(it.name)} <span class="price">${it.price} ouro</span></b><small>${esc(it.desc)}${have ? ` · você tem ${have}` : ''}</small>${cmp}</div>
        <div class="buy">${stepper(id, 20)}<button class="btn" data-act="buy" data-arg="${id}" ${after < 0 ? 'disabled' : ''}>Comprar · ${cost}</button><small>${after < 0 ? `faltam ${-after}` : `saldo depois: ${after}`}</small></div></div>`
    }).join('')
  } else {
    const inv = Object.entries(c.inventory).filter(([, q]) => q > 0)
    body = inv.length ? inv.map(([id, have]) => {
      const q = Math.min(st.qty[id] ?? 1, have)
      const gain = sellPrice(id) * q
      return `<div class="row shop ${ITEMS[id].rarity}">${icon('item_' + id)}<div class="grow"><b>${esc(ITEMS[id].name)} <span class="price">${sellPrice(id)} ouro</span></b><small>na mochila: ${have}</small></div>
        <div class="buy">${stepper(id, have)}<button class="btn alt" data-act="sell" data-arg="${id}">Vender · +${gain}</button><small>saldo depois: ${c.gold + gain}</small></div></div>`
    }).join('') : '<p>A mochila está vazia.</p>'
    const eq = SLOTS.map((s) => c.equipment[s]).filter(Boolean) as string[]
    if (eq.length) body += `<h3>Equipados (protegidos)</h3><p>Peças equipadas não aparecem para venda. Para vender, tire-as na mochila primeiro.</p>${eq.map((id) => itemRow(id, 1, '<span class="tag eq">🔒 equipado</span>')).join('')}`
  }
  showModal(`<div class="sheet shop">${closeX}<div class="npc-head"><span data-sprite="merchant"></span><div><h2>Banca da Odete</h2><p>“${st.shopTab === 'buy' ? 'Poções frescas e peças honestas. Olha antes de levar!' : 'Pago metade do preço de banca. Coisa equipada eu não pego.'}”</p></div></div>
    ${intro}<div class="purse">${icon('item_ouro')} <b>${c.gold}</b> de ouro</div>${tabs}${body}${sheetFoot()}</div>`, 'shop')
  for (const s of $('modal').querySelectorAll<HTMLElement>('[data-sprite]')) s.appendChild(scene.still(s.dataset.sprite!, 'idle0', 2))
}

// ------------------------------------------------------------------ quadro de caças
const previews = new Map<string, HTMLCanvasElement>()
function regionPreview(r: RegionId) {
  const lia = partyPref() === 'lia'
  const k = r + (st.char?.regions.includes(patrolKey(r)) ? ':p' : ':f') + (lia ? ':lia' : '') + ':' + heroSprite(st.char)
  let c = previews.get(k)
  if (!c) {
    const m = MAPS[REGIONS[r].map]
    let s = 3
    const rand = () => ((s = (s * 16807) % 2147483647) / 2147483647)
    const enc = encounterFor(r, rand, { first: !st.char?.regions.includes(patrolKey(r)), level: st.char?.level ?? 10 })
    c = scene.snapshot(m.id, [
      { sprite: heroSprite(st.char), x: m.hero[0], y: m.hero[1], ally: true },
      ...(lia ? [{ sprite: 'warrior', x: m.ally[0], y: m.ally[1], ally: true }] : []),
      ...enc.enemies.map((u) => ({ sprite: u.sprite, x: u.x, y: u.y })),
    ])
    previews.set(k, c)
  }
  return c
}
// mapa do mundo: as 10 zonas do catálogo (níveis 1–100); só as prontas têm arenas jogáveis
function worldMapHtml(c: Character) {
  return `<div class="worldmap" role="list" aria-label="Mapa do mundo">${ZONES.map((z, i) => {
    const open = z.ready && z.arenas.some((r) => c.regions.includes(r))
    const done = z.ready && z.arenas.every((r) => c.regions.includes(patrolKey(r as RegionId)))
    return `<div role="listitem" class="zone ${z.ready ? (open ? 'open' : 'ready') : 'soon'}${done ? ' done' : ''}" title="${esc(z.identity)}"><em>${i + 1}</em><b>${esc(z.name)}</b><small>${levelsLabel(z.levels)} · ${z.ready ? (done ? 'concluída' : open ? 'aberta' : 'bloqueada') : 'em preparação'}</small></div>`
  }).join('')}</div>`
}

function openHunts(fromScout = false) {
  const c = st.char
  if (!c) return
  let html = ''
  if (!st.hunt) {
    html = `<h2>Quadro de caçadas</h2><p>${fromScout ? '“Escolha para onde ir. Eu marco o caminho no portão.” — Vesna' : 'O portão leva às trilhas da região. Escolha um destino.'}</p>
      ${worldMapHtml(c)}
      ${REGION_ORDER.map((r, i) => {
        const d = REGIONS[r]
        const head = i === 0 || regionGroup(REGION_ORDER[i - 1]) !== regionGroup(r) ? `<h3 class="zone-head">${esc(regionGroup(r))}</h3>` : ''
        const open = c.regions.includes(r)
        const won = c.regions.includes(patrolKey(r))
        const warn = open && r !== 'cripta' && c.level < d.levels[0] - 1 ? ' · <span class="warn">acima do seu nível</span>' : ''
        return head + `<button class="row region ${open ? 'tap' : 'locked'}${r === 'cripta' && tutStep() ? ' pulse' : ''}" ${open ? `data-act="huntSel" data-arg="${r}"` : 'disabled'}>
          <div class="grow"><b>${esc(d.name)} ${won ? '<span class="tag eq">vencida</span>' : open ? '<span class="tag">nova</span>' : '<span class="tag lock">bloqueada</span>'}</b>
          <small>${d.arena ? esc(d.arena) + ' · ' : ''}${levelsLabel(d.levels)}${warn} · ${open ? esc(d.blurb) : esc(d.discover)}</small></div>${open ? '<span class="chev">›</span>' : ''}</button>`
      }).join('')}
      ${st.coop ? `<h3>Com amigos</h3><div class="inrow"><input id="joinCode" maxlength="6" placeholder="Código da sala" autocapitalize="characters"><button class="btn alt" data-act="coopJoin">Entrar</button></div>` : '<p class="muted">Grupo com amigos: <span class="tag lock">só no servidor</span></p>'}`
  } else {
    const r = st.hunt, d = REGIONS[r]
    const won = c.regions.includes(patrolKey(r))
    const drops = regionDrops(r)
    const dropRow = (id: string, label: string, keyId: string) => `<button class="drop ${ITEMS[id].rarity} ${st.dropOpen === keyId ? 'open' : ''}" data-act="drop" data-arg="${keyId}">${icon('item_' + id)}<span class="grow"><b>${esc(ITEMS[id].name)}</b><small>${label}</small>${st.dropOpen === keyId ? `<small class="eff">${esc(ITEMS[id].desc)}</small>` : ''}</span></button>`
    const guaranteed = Object.entries(firstClearItems(r, c.classe)).map(([id, q]) => dropRow(id, won ? 'já recebida na primeira vitória' : `garantida na primeira vitória${q > 1 ? ' ×' + q : ''}`, 'g:' + id)).join('')
      + firstClearLearn(r, c.classe).map((s) => `<div class="drop">${icon(SPELLS[s].icon)}<span class="grow"><b>${esc(SPELLS[s].name)}</b><small>habilidade nova · garantida na primeira vitória</small></span></div>`).join('')
      + (d.firstClear.recipes ?? []).map((id) => `<div class="drop">${icon('item_' + id)}<span class="grow"><b>Receita: ${esc(ITEMS[id].name)}</b><small>para a oficina · primeira vitória</small></span></div>`).join('')
      + (d.firstClear.gold ? `<div class="drop">${icon('item_ouro')}<span class="grow"><b>+${d.firstClear.gold} de ouro</b><small>bônus da primeira vitória</small></span></div>` : '')
      + (unlocksOf(d.id).length ? `<div class="drop">${icon('item_xp')}<span class="grow"><b>Revela ${unlocksOf(d.id).map((r) => esc(REGIONS[r].name)).join(' e ')}</b><small>e libera a patrulha desta região</small></span></div>` : `<div class="drop">${icon('item_xp')}<span class="grow"><b>Libera a patrulha</b><small>última região desta etapa</small></span></div>`)
    const chance = drops.map((x) => dropRow(x.item, `${x.chance >= 1 ? 'sempre cai' : Math.round(x.chance * 100) + '%'}${x.qty > 1 ? ' · ×' + x.qty : ''} · ${x.from}`, 'c:' + x.item + ':' + x.from)).join('')
    const tutor = r === 'cripta' && tutStep() === 'caca'
    const prize = [...Object.keys(firstClearItems(r, c.classe)).map((id) => ITEMS[id].name), ...firstClearLearn(r, c.classe).map((sp) => SPELLS[sp].name)]
    const pref = partyPref()
    const cp = c.chapter
    const goalLine = cp && !c.tutorial && PISTA_REGIONS.includes(r) && cp.step !== 'sino' && cp.step !== 'oficina'
      ? `<div class="goalrow ${cp.pistas.includes(r) ? 'ok' : ''}">${cp.pistas.includes(r) ? '✓ Pista encontrada aqui' : '◆ Pista do capítulo: ' + esc(d.goal)}</div>`
      : r === 'fundicao' ? `<div class="goalrow">◆ ${esc(d.goal)} · pisos acendem uma rodada antes; a alavanca abre uma faixa segura</div>` : ''
    html = `<button class="back" data-act="huntBack">‹ Destinos</button><h2>${esc(d.name)}</h2>
      ${tutor ? `<div class="coachbox"><span data-sprite="warrior"></span><p><b>Lia:</b> “Esqueletos rachados na ponte. Esta primeira você faz sozinho: ${esc(CLASS_TIP[c.classe].move.split('.')[0].toLowerCase())}. A vitória rende ${d.firstClear.gold} de ouro${prize.length ? ' e ' + esc(prize.join(' e ')) : ''}.”</p></div>` : ''}
      ${goalLine}
      <div class="company"><span>Companhia: <b>${pref === 'lia' ? 'Lia' : 'Solo'}</b></span>${tutor ? '<small class="muted">a primeira caça é sempre solo</small>' : '<button class="btn alt sm" data-act="company">Alterar</button>'}</div>
      ${partyChips(r)}
      <div class="preview" id="preview"></div>
      <div class="stats"><div class="stat"><small>Nível recomendado</small>${r === 'cripta' && c.level < d.levels[0]
        ? `<b>1–${d.levels[1]}</b><small>esqueletos rachados abaixo do nível ${d.levels[0]}</small>`
        : `<b>${d.levels[0] === d.levels[1] ? d.levels[0] : d.levels.join('–')}</b>${c.level < d.levels[0] - 1 ? '<small class="warn">você está no nível ' + c.level + '</small>' : ''}`}</div><div class="stat"><small>Descoberta</small><b class="sm">${esc(d.discover)}</b></div></div>
      <p>${esc(d.blurb)}</p>
      <h3>Criaturas</h3>${d.creatures.map((id) => { const e = ENEMIES[id]; return `<div class="row creature"><span data-sprite="${e.sprite}"></span><div class="grow"><b>${esc(e.name)}${e.boss ? ' <span class="tag boss">chefe</span>' : ''}</b><small>${esc(e.hint)}</small></div></div>` }).join('')}
      <h3>Recompensas garantidas</h3><div class="drops">${guaranteed}</div>
      <h3>Saque das criaturas</h3><p class="muted">Toque num item para ver o efeito. A chance vale para cada criatura derrotada.</p><div class="drops">${chance}</div>
      ${won ? `<p class="muted">Patrulha (${esc(CLASSES[c.classe].name)}): ${esc(CLASSES[c.classe].patrol)}</p>` : ''}
      ${r === 'fundicao' ? `<h3>Desafio da Fundição</h3><p>De 2 a 4 jogadores, sem auxiliares: o Sino Partido mais forte e escória saindo da fornalha. Uma alavanca exposta precisa de alguém cobrindo. Recompensa própria: receita da Insígnia da Fundição, Bronze Partido e 100 de ouro.</p>${st.coop ? '<div class="btns"><button class="btn alt" data-act="coopDesafio">Criar sala do Desafio</button></div>' : '<p class="muted"><span class="tag lock">só no servidor</span> precisa do jogo rodando com o servidor.</p>'}` : ''}
      <div class="btns sticky"><button class="btn big${tutor ? ' pulse' : ''}" data-act="huntGo" data-arg="${r}">Iniciar caça${pref === 'lia' ? ' com a Lia' : ' solo'}</button>${won ? `<button class="btn blue" data-act="huntPatrol" data-arg="${r}">Patrulhar</button>` : ''}${st.coop && !tutor ? `<button class="btn alt" data-act="coopCreate" data-arg="${r}">Em grupo</button>` : ''}<button class="btn alt" data-act="close">Fechar</button></div>`
  }
  showModal(`<div class="sheet hunts">${closeX}${html}${st.hunt ? '' : sheetFoot()}</div>`, 'hunts')
  for (const s of $('modal').querySelectorAll<HTMLElement>('[data-sprite]')) s.appendChild(scene.still(s.dataset.sprite!, 'idle0', 1))
  const pv = $('preview')
  if (pv && st.hunt) pv.appendChild(regionPreview(st.hunt))
  for (const s of $('modal').querySelectorAll<HTMLElement>('.party [data-sprite]')) { s.replaceChildren(scene.still(s.dataset.sprite!, 'idle0', 1)) }
}

// ------------------------------------------------------------------ resultado
function rewardHtml(rw: Reward) {
  const lines: string[] = []
  if (rw.already) lines.push('<p>Recompensa desta caçada já registrada na sua ficha.</p>')
  else {
    lines.push(`<div class="reward">${icon('item_xp')} +${rw.xp} XP${rw.levelUps ? ` · <b>subiu para o nível ${rw.level}!</b>` : ''}</div>`)
    lines.push(`<div class="reward">${icon('item_ouro')} +${rw.gold} de ouro</div>`)
  }
  const c = st.char
  for (const [id, q] of Object.entries(rw.items)) {
    const it = ITEMS[id]
    lines.push(`<div class="reward ${it.rarity}">${icon('item_' + id)} <span class="grow">${esc(it.name)}${q > 1 ? ' ×' + q : ''}${it.slot ? `<small>${esc(it.desc)}</small>` : ''}</span></div>`)
    // peça nova: a mesma comparação da mochila, com Equipar / Guardar
    if (it.slot && c && (c.inventory[id] ?? 0) > 0 && !st.kept.has(id) && c.equipment[it.slot] !== id) lines.push(diffHtml(c, id))
  }
  for (const s of rw.learned) lines.push(`<div class="reward">${icon(SPELLS[s].icon)} Nova habilidade: <b>${esc(SPELLS[s].name)}</b></div>`)
  for (const id of rw.recipes ?? []) lines.push(`<div class="reward epico">${icon('item_' + id)} Receita nova na oficina: <b>${esc(ITEMS[id].name)}</b></div>`)
  if (rw.goal === 'done' && rw.pista) lines.push(`<div class="reward raro">◆ Pista encontrada: a marca do sino em <b>${esc(REGIONS[rw.pista].name)}</b></div>`)
  else if (rw.goal === 'failed') lines.push('<div class="reward">◆ A pista desta região ficou para a próxima: cumpra o objetivo do canto do tabuleiro.</div>')
  if (rw.chapter === 'fundicao') lines.push('<div class="reward epico">As quatro pistas apontam para a <b>Fundição do Sino Partido</b>. O portão já leva até lá.</div>')
  if (rw.chapter === 'fim') lines.push('<div class="reward epico">O Sino Partido caiu. Volte à vila: o sino da praça vai ser refundido.</div>')
  for (const r of rw.regions) lines.push(`<div class="reward">${icon('item_xp')} Liberado: <b>${esc(regionName(r))}</b></div>`)
  return lines.join('')
}

function openResult(res: NonNullable<RoomState['result']>, region: RegionId | null) {
  const r = st.room
  const host = !r || r.hostId === st.me
  const rw = res.rewards[st.me]
  const reg = REGIONS[region ?? 'cripta']
  const partners = Object.entries(res.rewards).filter(([pid]) => pid !== st.me)
  const more = res.status === 'victory' && (res.stage ?? 1) < (res.stages ?? 1)
  let html = ''
  if (res.status === 'victory') {
    html += more ? `<h2>Encontro ${res.stage} de ${res.stages} vencido</h2><p>A Fundição continua. Entre os encontros a vida volta só em parte.</p>` : `<h2>Vitória!</h2><p>${esc(reg.name)} está limpa por agora.</p>`
    if (rw) html += rewardHtml(rw)
    if (partners.length) html += `<h3>Grupo</h3>${partners.map(([, p]) => `<p>${esc(p.name)} recebeu as próprias recompensas: +${p.xp} XP, +${p.gold} de ouro${Object.keys(p.items).length ? ', ' + Object.entries(p.items).map(([id, q]) => ITEMS[id].name + (q > 1 ? ' ×' + q : '')).join(', ') : ''}.</p>`).join('')}`
    if (rw?.first && region === 'cripta' && st.char?.tutorial === 'odete') html += `<p>A patrulha da Cripta foi liberada: fica para depois. Agora a Lia quer te apresentar alguém na vila.</p>`
    else if (rw?.first && region === 'cripta' && st.char?.classe === 'mago') html += `<p>Prepare a <b>Lança de Gelo</b> no grimório.</p>`
    if (res.story && host && r) {
      html += `<h3>O sino da cripta</h3><p>O sino ainda vibra depois da luta. A escolha fica na sua campanha.</p>
        <div class="choice"><button data-act="story" data-arg="tocar"><b>Tocar o sino</b><small>Mais esqueletos nas patrulhas, +25% XP</small></button>
        <button data-act="story" data-arg="silenciar"><b>Silenciar o sino</b><small>Patrulhas mais calmas</small></button></div>`
    } else if (res.story) html += `<p>O anfitrião está decidindo o destino do sino…</p>`
  } else if (res.retreat) {
    html += `<h2>Você recuou</h2><p>Nada foi perdido além das poções usadas. A vila fica logo depois do portão.</p>`
  } else {
    html += tutStep() === 'caca' && region === 'cripta'
      ? `<h2>Derrota</h2><p>Os esqueletos foram mais rápidos desta vez. Nada se perdeu.</p><div class="coachbox"><p><b>Lia:</b> “Fica atrás de mim e acerta de longe; se a vida baixar, beba uma poção. Eles voltaram mais rachados, vamos de novo!”</p></div>`
      : `<h2>Derrota</h2><p>Seu progresso está salvo. Volte à vila, compre poções ou troque o equipamento antes de tentar de novo.</p>`
  }
  const tutorialRun = region === 'cripta' && !!st.char?.tutorial && (st.char.tutorial === 'caca' || (st.char.tutorial === 'odete' && !!rw?.first))
  const btns: string[] = []
  if (r && tutorialRun && host && r.kind === 'solo') {
    // primeira caça: só o próximo passo do tutorial
    btns.push(res.status === 'victory' ? `<button class="btn big pulse" data-act="leave">Voltar à vila</button>` : `<button class="btn big pulse" data-act="next">Tentar novamente</button><button class="btn alt" data-act="leave">Voltar à vila</button>`)
  } else if (r && !(res.story && host)) {
    if (more && host) btns.push(`<button class="btn big" data-act="next">Seguir para o encontro ${(res.stage ?? 1) + 1}</button>`)
    btns.push(`<button class="btn ${more ? 'alt' : 'big'}" data-act="leave">Voltar à vila</button>`)
    const retryStage = res.status === 'defeat' && !res.retreat && region === 'fundicao' && (res.stages ?? 1) > 1 && (res.stage ?? 1) > 1
    if (host && !more) btns.push(`<button class="btn" data-act="next">${res.status === 'victory' ? 'Caçar novamente' : retryStage ? `Tentar de novo o encontro ${res.stage}` : 'Tentar de novo'}</button>`)
    if (host && r.kind === 'solo' && unlockedPatrol(region ?? 'cripta') && res.status === 'victory' && !more) btns.push(`<button class="btn blue" data-act="patrol">Patrulhar</button>`)
    if (!host) btns.push(`<button class="btn" data-act="coopReady">${r.ready[st.me] ? 'Pronto ✓ (toque para cancelar)' : 'Pronto para a próxima'}</button><p>O anfitrião começa quando todos marcarem Pronto.</p>`)
    else if (r.kind === 'coop') { const w = (r.guests ?? []).filter((g) => !r.ready[g]); if (w.length) btns.push(`<p>Aguardando Pronto: ${w.map((g) => esc(r.names[g] ?? '?')).join(', ')}</p>`) }
  }
  if (!r) btns.push(`<button class="btn alt" data-act="close">Fechar</button>`)
  showModal(`<div class="sheet ${res.status}">${r ? '' : closeX}${html}<div class="btns">${btns.join('')}</div></div>`, 'result')
}

function openPatrolSummary(s: PatrolSummary) {
  const items = Object.entries(s.items)
  showModal(`<div class="sheet victory">${closeX}<h2>Patrulha encerrada</h2>${s.reason ? `<p>${esc(s.reason)}</p>` : `<p>De volta à vila depois de patrulhar ${esc(REGIONS[s.region ?? 'cripta'].name)}. Tudo já está na sua ficha.</p>`}
    <div class="stats">
      <div class="stat"><small>Incursões</small><b>${s.incursions}</b></div>
      <div class="stat"><small>Vitórias</small><b>${s.wins}</b></div>
      <div class="stat"><small>Experiência</small><b>+${s.xp} XP</b></div>
      <div class="stat"><small>Ouro</small><b>+${s.gold}</b></div>
    </div>
    ${s.levelUps ? `<p><b>Subiu ${s.levelUps} nível${s.levelUps > 1 ? 'is' : ''}!</b></p>` : ''}
    <h3>Itens</h3>${items.length ? items.map(([id, q]) => itemRow(id, q, ITEMS[id].slot && st.char?.inventory[id] ? `<button class="btn alt sm" data-act="compare" data-arg="${id}">Comparar</button>` : '')).join('') : '<p>Nenhum item desta vez.</p>'}
    <div class="btns"><button class="btn blue" data-act="patrolAgain" data-arg="${s.region ?? 'cripta'}">Patrulhar de novo</button><button class="btn alt" data-act="dismissPatrol">Ficar na vila</button></div></div>`, 'patrol')
}

// ------------------------------------------------------------------ grupo
function openChat() {
  st.panel = 'chat'
  $('modal').hidden = false
  renderChatPanel(true)
}
function renderChatPanel(focus = false) {
  const r = st.room
  const prevInput = ($('chatInput') as HTMLInputElement | null)?.value ?? ''
  const coop = r?.kind === 'coop'
  const invite = r?.code ? `${location.origin}${location.pathname}?sala=${r.code}` : ''
  let head = ''
  if (!coop) {
    head = `<p>${st.mode === 'village' ? 'Na vila você escolhe a companhia antes de cada caçada: solo, a Lia (contratada) ou amigos.' : 'Caçada solo. Se a Lia veio junto, ela comenta a luta aqui.'}</p>
      ${st.coop ? `<h3>Jogar com amigos</h3><p>No quadro de caçadas, escolha um destino e toque em <b>Em grupo</b>. Até 4 heróis, cada um com a própria ficha, itens e recompensas.</p>
      <div class="inrow" style="margin-top:10px"><input id="joinCode" maxlength="6" placeholder="Código da sala" autocapitalize="characters"><button class="btn alt" data-act="coopJoin">Entrar</button></div>`
      : '<p><span class="tag lock">só no servidor</span> O cooperativo precisa do servidor (npm run dev). Esta prévia roda o jogo solo no navegador.</p>'}`
  } else {
    const ids = [r.hostId, ...(r.guests ?? [])]
    const members = ids.map((pid) => { const u = r.battle.units.find((x) => x.owner === pid); return `${esc(r.names[pid] ?? '?')} (${esc(CLASSES[u?.cls ?? 'mago']?.name ?? '')})${pid === r.hostId ? ' · anfitrião' : r.ready[pid] ? ' · Pronto' : ''}${r.online[pid] ? '' : ' · offline'}` }).join(' · ')
    head = `<div class="row"><div class="grow"><small>Sala privada · ${esc(REGIONS[r.region ?? 'cripta'].name)}${r.variant === 'desafio' ? ' · Desafio' : ''} · ${ids.length}/${MAX_PARTY}</small><div class="code">${r.code}</div><small>${members}</small></div><button class="btn" data-act="copy">Copiar convite</button></div>
      <p style="word-break:break-all;font-size:12px">${esc(invite)}</p>`
  }
  const msgs = (r?.chat ?? []).slice(-40).map((m) => `<div class="msg ${m.kind}${m.pid === st.me ? ' mine' : ''}">${m.kind === 'system' ? esc(m.text) : `<b>${esc(m.who)}:</b> ${esc(m.text)}`}</div>`).join('')
  const input = coop
    ? `<div class="inrow"><input id="chatInput" maxlength="200" placeholder="Mensagem para a sala" value="${esc(prevInput)}"><button class="btn" data-act="sendChat">Enviar</button></div>
       <div class="btns"><button class="btn alt" data-act="markMode">Marcar casa</button><button class="btn alt" data-act="coopLeave">Sair da sala</button></div>
       <p>Dica: segure o dedo numa casa para marcá-la.</p>`
    : ''
  $('modal').innerHTML = `<div class="sheet">${closeX}<h2>Grupo</h2>${head}${r ? `<div class="msgs" id="msgs">${msgs}</div>` : ''}${input}${sheetFoot()}</div>`
  const box = $('msgs')
  if (box) box.scrollTop = box.scrollHeight
  st.chatSeen = r?.chat.at(-1)?.id ?? 0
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
    <div class="inrow"><input id="nameInput" maxlength="16" value="${esc(c?.name === 'Zarathos' && st.room?.guests?.includes(st.me) ? 'Zarathos II' : c?.name ?? '')}"><button class="btn" data-act="saveName">Salvar</button></div>
    <div class="btns"><button class="btn alt" data-act="close">Manter</button></div></div>`, 'name')
}

if (import.meta.env.DEV) Object.assign(window, { __mds: { scene, st, vil, send: (m: ClientMsg) => send(m), cellCss: (x: number, y: number) => scene.cellCss(x, y) } })

void main()
