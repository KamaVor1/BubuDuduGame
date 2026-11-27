import type { Cell } from './board.ts'

export const kitchenSide = 4
export const noteCell: Readonly<Cell> = { row: 1, col: 2 }
export const cookieCell: Readonly<Cell> = { row: 3, col: 2 }
export type Utensil = 'saucer' | 'tin' | 'tray' | 'sugar' | 'spoons' | 'bottle' | 'cup'
export type Piece = Readonly<Cell & { kind: Utensil; width: number; height: number }>
export type KitchenTable = readonly Piece[]

export function initialTable(): KitchenTable {
  return [
    { kind: 'saucer', row: 0, col: 2, width: 2, height: 2 },
    { kind: 'tray', row: 3, col: 2, width: 2, height: 1 },
    { kind: 'tin', row: 0, col: 1, width: 1, height: 2 },
    { kind: 'sugar', row: 2, col: 2, width: 1, height: 1 },
    { kind: 'spoons', row: 2, col: 0, width: 2, height: 1 },
    { kind: 'bottle', row: 0, col: 0, width: 1, height: 2 },
    { kind: 'cup', row: 2, col: 3, width: 1, height: 1 },
  ]
}

function pieceAt(table: KitchenTable, cell: Cell) {
  return table.find(p => cell.row >= p.row && cell.row < p.row + p.height &&
    cell.col >= p.col && cell.col < p.col + p.width)
}

export function cookieVisible(table: KitchenTable) {
  return !pieceAt(table, cookieCell)
}

export function slide(table: KitchenTable, from: Cell, to: Cell): KitchenTable {
  const dr = to.row - from.row
  const dc = to.col - from.col
  if (![from.row, from.col, dr, dc].every(Number.isInteger) || Math.abs(dr) + Math.abs(dc) !== 1) return table
  const piece = pieceAt(table, from)
  if (!piece) return table
  const row = piece.row + dr
  const col = piece.col + dc
  if (row < 0 || col < 0 || row + piece.height > kitchenSide || col + piece.width > kitchenSide) return table
  const blocked = table.some(p => p !== piece && col < p.col + p.width && col + piece.width > p.col &&
    row < p.row + p.height && row + piece.height > p.row)
  if (blocked) return table
  return table.map(p => p === piece ? { ...piece, row, col } : p)
}

export type TableMove = { from: Cell; to: Cell; kind: Utensil }

export function findNoteMove(table: KitchenTable): TableMove | undefined {
  if (noteVisible(table)) return
  const key = (layout: KitchenTable) => layout.map(p => (p.row * kitchenSide + p.col).toString(16)).join('')
  const queue: { table: KitchenTable; first?: TableMove }[] = [{ table }]
  const seen = new Set([key(table)])
  for (const state of queue) {
    for (const from of state.table) {
      for (const [dr, dc] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) {
        const to = { row: from.row + dr, col: from.col + dc }
        const next = slide(state.table, from, to)
        if (next === state.table) continue
        const id = key(next)
        if (seen.has(id)) continue
        const first = state.first ?? { from, to, kind: from.kind }
        if (noteVisible(next)) return first
        seen.add(id)
        queue.push({ table: next, first })
      }
    }
  }
}

export function noteVisible(table: KitchenTable) {
  return !pieceAt(table, noteCell)
}
