// Geometria isométrica (em "pixels de arte"; a cena é ampliada inteira no cliente).
// Combate usa um tabuleiro 8×8; a Vila do Sino usa 10×10 com o mesmo ângulo de câmera.
export const TW = 32 // largura do losango de uma casa
export const TH = 20 // altura do losango de uma casa
export const N = 8 // tabuleiro de combate N x N
export const WALL_H = 48 // altura das paredes do fundo
export const SLAB = 10 // espessura da laje na frente

export const originOf = (n: number) => ({ x: (n * TW) / 2, y: WALL_H + 8 })
export const sceneW = (n: number) => n * TW
export const sceneH = (n: number) => originOf(n).y + n * TH + SLAB + 2

export const ORIGIN = originOf(N) // vértice superior da casa (0,0)
export const SCENE_W = sceneW(N)
export const SCENE_H = sceneH(N)

// Cripta: o canal corre ao longo de x na linha y = 4; a ponte atravessa em (4,4)
export const CANAL_ROW = 4
export const BRIDGE = { x: 4, y: 4 }
export const BELL_CELL = { x: 0, y: 0 }
export const HOLD_CELL = { x: 4, y: 5 }

export function cellTop(gx: number, gy: number, n = N) {
  const o = originOf(n)
  return { x: o.x + ((gx - gy) * TW) / 2, y: o.y + ((gx + gy) * TH) / 2 }
}
export function cellCenter(gx: number, gy: number, n = N) {
  const t = cellTop(gx, gy, n)
  return { x: t.x, y: t.y + TH / 2 }
}
export function screenToCell(x: number, y: number, n = N) {
  const o = originOf(n)
  const dx = (x - o.x) / (TW / 2)
  const dy = (y - o.y) / (TH / 2)
  return { x: Math.floor((dx + dy) / 2), y: Math.floor((dy - dx) / 2) }
}
export const inBounds = (x: number, y: number, n = N) => x >= 0 && y >= 0 && x < n && y < n

// Ordem de desenho do cenário isométrico (camada de personagens e objetos): quem está mais abaixo na tela
// (y maior) fica na frente. Entre linhas vizinhas o y do centro muda TH/2 = 10 px → 100 de profundidade, então os
// desempates abaixo (no máximo 5) nunca invertem linhas. Na mesma altura: base < inimigo < aliado < ator da vila < objeto.
// Chão, efeitos e primeiro plano (copas, samambaias) ficam em camadas separadas, abaixo e acima desta.
export const DEPTH = { base: 0, enemy: 0, ally: 1, unit: 1, actor: 2, fire: 3, prop: 5 } as const
export const depthOf = (py: number, layer: keyof typeof DEPTH) => py * 10 + DEPTH[layer]
