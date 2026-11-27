export type Ingredient = 'berry' | 'chocolate' | 'cookie' | 'lemon'
export type Tile = Ingredient | 'drawer' | null
export type Cell = Readonly<{ row: number; col: number }>
export type Board = ReadonlyArray<ReadonlyArray<Tile>>
export const side = 6
export const drawerCells: Cell[] = [{ row:1, col:0 }, { row:0, col:4 }, { row:3, col:3 }, { row:4, col:1 }, { row:5, col:5 }]

export function freshBoard(): Board {
  const b = 'berry', h = 'chocolate', c = 'cookie', l = 'lemon'
  return [
    [b, h, b, c, l, h],
    [c, b, l, h, c, l],
    [l, c, h, b, l, c],
    [h, l, b, c, h, b],
    [b, h, c, l, b, h],
    [c, b, l, h, c, l],
  ]
}

function inside({ row, col }: Cell): boolean {
  return Number.isInteger(row) && Number.isInteger(col)
    && row >= 0 && col >= 0 && row < side && col < side
}

function findMatches(board: Board) {
  const marked = new Set<number>()
  let spoons = 0
  for (let row = 0; row < side; row++) {
    for (let col = 0; col < side; col++) {
      const tile = board[row][col]
      if (!tile || tile === 'drawer') continue
      for (const [dy, dx] of [[0, 1], [1, 0]]) {
        if (board[row - dy]?.[col - dx] === tile) continue
        let length = 1
        while (board[row + dy * length]?.[col + dx * length] === tile) length++
        if (length < 3) continue
        if (length >= 4) spoons++
        for (let i = 0; i < length; i++) marked.add((row + dy * i) * side + col + dx * i)
      }
    }
  }
  const cells = [...marked].map(index => ({ row: Math.floor(index / side), col: index % side }))
  return { cells, spoons }
}

export function matches(board: Board): Cell[] {
  return findMatches(board).cells
}

export function swap(board: Board, from: Cell, to: Cell): Board | undefined {
  if (!inside(from) || !inside(to) || Math.abs(from.row - to.row) + Math.abs(from.col - to.col) !== 1) return
  if (board[from.row][from.col] === 'drawer' || board[to.row][to.col] === 'drawer') return
  const next = board.map(row => [...row])
  next[from.row][from.col] = board[to.row][to.col]
  next[to.row][to.col] = board[from.row][from.col]
  return next
}

export function hint(board: Board): [Cell, Cell] | undefined {
  const locked = drawerCells.filter(({ row, col }) => board[row][col] === 'drawer')
  let best: [Cell, Cell] | undefined
  let bestDistance = Infinity
  for (let row = 0; row < side; row++) {
    for (let col = 0; col < side; col++) {
      const from = { row, col }
      for (const to of [{ row: row + 1, col }, { row, col: col + 1 }]) {
        const next = swap(board, from, to)
        if (!next) continue
        const line = matches(next)
        if (!line.length) continue
        if (!locked.length) return [from, to]
        const distance = Math.min(...locked.flatMap(d => line.map(c => Math.abs(c.row - d.row) + Math.abs(c.col - d.col))))
        if (distance === 1) return [from, to]
        if (distance < bestDistance) {
          bestDistance = distance
          best = [from, to]
        }
      }
    }
  }
  return best
}

export type Travel = { tile: Ingredient; from: Cell; to: Cell }
export type BoardStep =
  | { kind: 'swap' | 'rollback' | 'fall' | 'refill'; board: Board; travel: Travel[] }
  | { kind: 'shuffle'; board: Board }
  | { kind: 'remove'; board: Board; cells: Cell[]; opened: Cell[]; collected: Ingredient[]; spoons: number }

export function shuffleBoard(board: Board, random: () => number): Board {
  const tiles = board.flat().filter(tile => tile !== 'drawer')
  for (let tries = 0; tries < 8; tries++) {
    for (let i = tiles.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1))
      const saved = tiles[i]
      tiles[i] = tiles[j]
      tiles[j] = saved
    }
    let index = 0
    const shuffled = board.map(row => row.map(tile => tile === 'drawer' ? tile : tiles[index++]))
    if (!matches(shuffled).length && hint(shuffled)) return shuffled
  }
  // Bring three equal ingredients to the first row using only legal adjacent swaps.
  // Stop one swap before the first match, so the player can make that move.
  const target = tiles.find(tile => tiles.filter(other => other === tile).length >= 3)!
  let current = board
  for (let col = 0; col < 3; col++) {
    const destination = { row: 0, col }
    const queue = [destination]
    const previous = new Map<Cell, Cell>()
    const seen = new Set([col])
    for (const cell of queue) {
      if (current[cell.row][cell.col] === target) {
        let step = cell
        while (previous.has(step)) {
          const toward = previous.get(step)!
          const next = swap(current, step, toward)!
          if (matches(next).length) return current
          current = next
          step = toward
        }
        break
      }
      for (const [dy, dx] of [[0, 1], [1, 0], [0, -1], [-1, 0]]) {
        const neighbor = { row: cell.row + dy, col: cell.col + dx }
        const index = neighbor.row * side + neighbor.col
        if (!inside(neighbor) || seen.has(index) || (neighbor.row === 0 && neighbor.col < col)) continue
        if (current[neighbor.row][neighbor.col] === 'drawer') continue
        seen.add(index)
        queue.push(neighbor)
        previous.set(neighbor, cell)
      }
    }
  }
  throw new Error('Three adjacent equal ingredients must form a line')
}

export function* resolveMove(board: Board, from: Cell, to: Cell, swapped: Board,
  draw: () => Ingredient): Generator<BoardStep> {
  const travel = [{ from, to, tile: board[from.row][from.col] as Ingredient }, { from: to, to: from, tile: board[to.row][to.col] as Ingredient }]
  yield { kind: 'swap', board: swapped, travel }
  const match = findMatches(swapped)
  if (!match.cells.length) {
    yield { kind: 'rollback', board, travel: travel.map(item => ({ ...item, from: item.to, to: item.from })) }
    return
  }
  yield* resolveClearing(swapped, match.cells, match.spoons, draw)
}

export function clearRow(board: Board, row: number, draw: () => Ingredient) {
  return resolveClearing(board, board[row].flatMap((tile, col) => tile === 'drawer' ? [] : [{ row, col }]), 0, draw, false)
}

function* resolveClearing(current: Board, cells: Cell[], spoons: number, draw: () => Ingredient, match = true): Generator<BoardStep> {
  while (cells.length) {
    const empty = current.map(row => [...row])
    const collected = cells.map(({ row, col }) => current[row][col] as Ingredient)
    const opened = match ? drawerCells.filter(d => current[d.row][d.col] === 'drawer' &&
      cells.some(c => Math.abs(c.row - d.row) + Math.abs(c.col - d.col) === 1)) : []
    for (const { row, col } of [...cells, ...opened]) empty[row][col] = null
    yield { kind: 'remove', board: empty, cells, opened, collected, spoons }

    const fallen = empty.map(row => [...row])
    const falling: Travel[] = []
    for (let col = 0; col < side; col++) {
      let target = side - 1
      for (let row = side - 1; row >= 0; row--) {
        const tile = empty[row][col]
        if (tile === 'drawer') { target = row - 1; continue }
        if (!tile) continue
        if (row !== target) {
          fallen[row][col] = null
          fallen[target][col] = tile
          falling.push({ from: { row, col }, to: { row: target, col }, tile })
        }
        target--
      }
    }
    if (falling.length) yield { kind: 'fall', board: fallen, travel: falling }

    const filled = fallen.map(row => [...row])
    const arrivals: Travel[] = []
    for (let col = 0; col < side; col++) {
      for (let start = 0; start < side;) {
        if (fallen[start][col]) { start++; continue }
        let end = start + 1
        while (end < side && !fallen[end][col]) end++
        for (let row = start; row < end; row++) {
          const tile = draw()
          filled[row][col] = tile
          arrivals.push({ from: { row: start ? row : row - end, col }, to: { row, col }, tile })
        }
        start = end
      }
    }
    yield { kind: 'refill', board: filled, travel: arrivals }
    current = filled
    const next = findMatches(current)
    cells = next.cells
    spoons = next.spoons
    match = true
  }
}
