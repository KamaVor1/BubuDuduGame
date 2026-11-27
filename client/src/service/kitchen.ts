import type { Cell } from '../domain/board.ts'
import { findNoteMove, type TableMove, cookieCell, cookieVisible, initialTable, noteCell, noteVisible, slide } from '../domain/kitchen.ts'
import type { KitchenResult } from '../shared/attempt.ts'

export class KitchenAttempt {
  readonly attemptId: number
  table = initialTable()
  ready = true
  hint?: TableMove
  readingCookie = false
  cookiePacked = false

  constructor(attemptId: number) {
    this.attemptId = attemptId
  }

  showHint() {
    if (this.ready && !this.readingCookie) this.hint = findNoteMove(this.table)
  }

  reset() {
    if (!this.ready || this.readingCookie) return
    this.table = initialTable()
    this.hint = undefined
  }

  inspect(cell: Cell): KitchenResult | undefined {
    if (!this.ready || this.readingCookie) return
    if (cell.row === noteCell.row && cell.col === noteCell.col && noteVisible(this.table)) {
      this.ready = false
      return { sceneId: 'kitchen', attemptId: this.attemptId }
    }
    if (!this.cookiePacked && cell.row === cookieCell.row && cell.col === cookieCell.col && cookieVisible(this.table)) {
      this.readingCookie = true
    }
  }

  returnToTable() {
    if (this.readingCookie) this.cookiePacked = true
    this.readingCookie = false
  }

  move(from: Cell, to: Cell) {
    if (!this.ready || this.readingCookie) return
    const next = slide(this.table, from, to)
    if (next === this.table) return
    this.table = next
    this.hint = undefined
  }

  cancel() {
    this.ready = false
  }
}
