// Tiles have two ports. Directions run clockwise from north.
export type Tile = readonly [number, number]
const locks = [
  { name: 'Ручка', side: 3, route: [0, 1, 2, 5, 4, 3, 6, 7, 8] },
  { name: 'Пружина', side: 4, route: [0, 4, 8, 12, 13, 9, 5, 1, 2, 3, 7, 6, 10, 14, 15] },
  { name: 'Засов', side: 5, route: [0, 1, 2, 3, 4, 9, 14, 13, 8, 7, 6, 5, 10, 15, 20, 21, 16, 11, 12, 17, 22, 23, 18, 19, 24] },
]

function shuffledLock(stage: number): Tile[] {
  const { side, route } = locks[stage]
  const direction = (delta: number) => [-side, 1, side, -1].indexOf(delta)
  return Array.from({ length: side * side }, (_, cell) => {
    const index = route.indexOf(cell)
    const inlet = index <= 0 ? 3 : direction(route[index - 1] - cell)
    const outlet = index === -1 ? 0 : index === route.length - 1 ? 1 : direction(route[index + 1] - cell)
    const turns = 1 + (cell * 7 + stage * 2 + Math.floor(cell / side)) % 3
    return [(inlet + turns) % 4, (outlet + turns) % 4]
  })
}

export function tracePath(tiles: readonly Tile[]) {
  const side = Math.sqrt(tiles.length)
  const path: number[] = []
  const visited = new Set<number>()
  let cell = 0
  let inlet = 3
  while (!visited.has(cell) && tiles[cell].includes(inlet)) {
    visited.add(cell)
    path.push(cell)
    const [first, second] = tiles[cell]
    const outlet = first === inlet ? second : first
    if (cell === tiles.length - 1 && outlet === 1) return { path, firstBreak: null, complete: true }
    const row = Math.floor(cell / side) + [-1, 0, 1, 0][outlet]
    const col = cell % side + [0, 1, 0, -1][outlet]
    if (row < 0 || row >= side || col < 0 || col >= side) break
    cell = row * side + col
    inlet = (outlet + 2) % 4
  }
  return { path, firstBreak: cell, complete: false }
}

export class Workshop {
  stage = 0
  tiles = shuffledLock(0)
  get last() { return this.stage === locks.length - 1 }
  get lock() { return locks[this.stage] }

  advance() {
    if (this.last || !tracePath(this.tiles).complete) return false
    this.tiles = shuffledLock(++this.stage)
    this.hintCell = null
    return true
  }
  hintCell: number | null = null

  rotate(cell: number) {
    const [first, second] = this.tiles[cell]
    this.tiles[cell] = [(first + 1) % 4, (second + 1) % 4]
    this.hintCell = null
  }

  hint() {
    this.hintCell = tracePath(this.tiles).firstBreak
  }
}
