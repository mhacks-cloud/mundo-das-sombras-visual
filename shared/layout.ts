// Geometria fixa da Cripta do Sino (em "pixels de arte"; a cena é ampliada inteira no cliente).
export const TW = 32 // largura do losango de uma casa
export const TH = 20 // altura do losango de uma casa
export const N = 8 // tabuleiro N x N
export const WALL_H = 48 // altura das paredes do fundo
export const ORIGIN = { x: 128, y: 56 } // vértice superior da casa (0,0)
export const SLAB = 10 // espessura da laje na frente
export const SCENE_W = 256
export const SCENE_H = ORIGIN.y + N * TH + SLAB + 2

export const CANAL_ROW = 4 // o canal corre ao longo de x, na linha y = 4
export const BRIDGE = { x: 4, y: 4 } // ponte de tábuas atravessa o canal
export const BELL_CELL = { x: 0, y: 0 } // o sino ocupa o canto do fundo
export const HOLD_CELL = { x: 4, y: 5 } // entrada da ponte do lado dos heróis

export function cellTop(gx: number, gy: number) {
  return { x: ORIGIN.x + ((gx - gy) * TW) / 2, y: ORIGIN.y + ((gx + gy) * TH) / 2 }
}
export function cellCenter(gx: number, gy: number) {
  const t = cellTop(gx, gy)
  return { x: t.x, y: t.y + TH / 2 }
}
export function screenToCell(x: number, y: number) {
  const dx = (x - ORIGIN.x) / (TW / 2)
  const dy = (y - ORIGIN.y) / (TH / 2)
  return { x: Math.floor((dx + dy) / 2), y: Math.floor((dy - dx) / 2) }
}
export const inBounds = (x: number, y: number) => x >= 0 && y >= 0 && x < N && y < N
export const isCanal = (x: number, y: number) => y === CANAL_ROW
export const isBridge = (x: number, y: number) => x === BRIDGE.x && y === BRIDGE.y
export const isWalkable = (x: number, y: number) =>
  inBounds(x, y) && !(x === BELL_CELL.x && y === BELL_CELL.y) && (!isCanal(x, y) || isBridge(x, y))
