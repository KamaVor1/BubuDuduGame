import { clearRow, drawerCells, freshBoard, hint, resolveMove, shuffleBoard, side, swap, type Board, type BoardStep, type Cell, type Ingredient } from '../domain/board.ts'
import type { CafeResult } from '../shared/attempt.ts'

const ingredients: Ingredient[] = ['berry', 'chocolate', 'cookie', 'lemon']

export class CafeAttempt {
  readonly identity: CafeResult
  board: Board = freshBoard()
  fragments = 0
  firstMove = true
  spoons = 0
  spoonSelected = false
  private seed = 1
  private active = true
  private moving = false

  constructor(identity: CafeResult, rehearsal?: string | null) {
    this.identity = identity
    if (rehearsal === 'four') {
      this.board = [
        ['lemon', 'berry', 'cookie', 'cookie', 'lemon', 'chocolate'],
        ['berry', 'chocolate', 'berry', 'berry', 'berry', 'lemon'],
        ...this.board.slice(2),
      ]
      this.firstMove = false
    } else if (rehearsal === 'deadlock') {
      this.board = this.board.map((row, r) => row.map((_, c) => ingredients[(r + c) % ingredients.length]))
      this.spoons = 1
      this.firstMove = false
    }
    this.board = this.board.map((row, r) => row.map((tile, c) =>
      drawerCells.some(d => d.row === r && d.col === c) ? 'drawer' : tile))
  }

  get ready() { return this.active && !this.moving }

  cancel() { this.active = false }

  private random = () => {
    this.seed = (Math.imul(1664525, this.seed) + 1013904223) >>> 0
    return this.seed / 4294967296
  }

  private draw = () => ingredients[Math.floor(this.random() * ingredients.length)]

  selectSpoon() {
    if (this.ready && this.spoons > 0) this.spoonSelected = !this.spoonSelected
  }

  useSpoon(row: number) {
    if (!this.ready || !this.spoonSelected || !Number.isInteger(row) || row < 0 || row >= side) return
    this.spoonSelected = false
    this.spoons--
    this.moving = true
    return this.advance(clearRow(this.board, row, this.draw))
  }

  settle() {
    if (!this.ready || hint(this.board)) return
    this.moving = true
    return this.advance()
  }

  move(from: Cell, to: Cell) {
    if (!this.ready || this.spoonSelected) return
    const exchanged = swap(this.board, from, to)
    if (!exchanged) return
    this.moving = true
    return this.advance(resolveMove(this.board, from, to, exchanged, this.draw))
  }

  private *advance(steps?: Generator<BoardStep>): Generator<BoardStep, CafeResult | undefined> {
    while (this.active && steps) {
      const step = steps.next()
      if (step.done) break
      this.board = step.value.board
      if (step.value.kind === 'remove') {
        this.firstMove = false
        this.spoons += step.value.spoons
        this.fragments += step.value.opened.length
      }
      yield step.value
    }
    if (this.active && this.fragments === drawerCells.length) {
      this.active = false
      return this.identity
    }
    if (this.active && !hint(this.board)) {
      this.board = shuffleBoard(this.board, this.random)
      yield { kind: 'shuffle', board: this.board }
    }
    this.moving = false
  }
}
