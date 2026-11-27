import Phaser from 'phaser'
import { hint, side, type Board, type BoardStep, type Cell, type Ingredient } from '../domain/board.ts'
import { CafeAttempt } from '../service/cafe.ts'
import type { CafeResult } from '../shared/attempt.ts'
import { bindGesture } from './gesture.ts'

const tileSize = 80
const center = (index: number) => (index + 0.5) * tileSize
const icons = { cookie: '🍪', chocolate: '🍫', lemon: '🍋' }
const names: Record<Ingredient, string> = { berry: 'ягоды', cookie: 'печенье', chocolate: 'шоколад', lemon: 'лимон' }
export type ShowStep = (attempt: CafeAttempt, message: string, result?: CafeResult) => void

export class BoardScene extends Phaser.Scene {
  private readonly attempt: CafeAttempt
  private readonly show: ShowStep
  private gesture?: ReturnType<typeof bindGesture>
  private closed = false
  private ready = false
  private message = ''
  private readonly pieces = new Map<number, Phaser.GameObjects.Text | Phaser.GameObjects.Image>()
  private readonly reduced = window.matchMedia('(prefers-reduced-motion: reduce)')

  constructor(attempt: CafeAttempt, show: ShowStep, private readonly strawberryImage: string) {
    super('cafe')
    this.attempt = attempt
    this.show = show
  }

  preload() {
    this.load.image('strawberry', this.strawberryImage)
  }

  create() {
    if (this.closed) return
    this.paint(this.attempt.board)
    this.gesture = bindGesture(this.game.canvas, side, 'swap', () => this.attempt.ready,
      (from, to) => this.play(this.attempt.move(from, to)),
      cell => this.play(this.attempt.useSpoon(cell.row)), () => this.attempt.spoonSelected)
    this.ready = true
    const shuffle = this.attempt.settle()
    if (shuffle) this.play(shuffle)
    else this.show(this.attempt, this.attempt.firstMove ? 'Сдвинь ягодку во втором столбце на клетку вверх.' : 'Подсказка Бубу покажет ход.')
  }

  private play(steps: ReturnType<CafeAttempt['move']>) {
    if (!steps) return
    this.paint(this.attempt.board)
    this.message = ''
    let earned = 0
    const next = () => {
      if (this.closed) return
      const phase = steps.next()
      if (phase.done) {
        if (earned && !phase.value) this.message += ' Ложка в запасе! Выбери ложку, затем нажми строку.'
        this.show(this.attempt, this.message, phase.value)
        return
      }
      const step = phase.value
      if (step.kind === 'remove') {
        earned += step.spoons
        const counts = new Map<Ingredient, number>()
        for (const tile of step.collected) counts.set(tile, (counts.get(tile) ?? 0) + 1)
        this.message = step.opened.length ? 'Ящик открыт! Внутри клочок записки с цифрами.' :
          'Разложили ' + [...counts].map(([tile, count]) => names[tile] + ' × ' + count).join(', ') + '.'
      } else if (step.kind === 'shuffle') {
        this.message = 'Бубу перемешивает фишки. Сейчас появится ход!'
      } else if (step.kind === 'rollback') {
        this.message = 'Здесь нет ряда. Попробуй другой обмен.'
      }
      this.show(this.attempt, this.message)
      this.animateStep(step, () => {
        if (this.closed) return
        this.paint(step.board)
        if (step.kind === 'shuffle') this.message = 'Бубу перемешала фишки. Попробуй новый ход.'
        next()
      })
    }
    next()
  }

  private animateStep(step: BoardStep, done: () => void) {
    if (step.kind === 'shuffle') {
      this.time.delayedCall(this.reduced.matches ? 300 : 650, done)
      return
    }
    if (step.kind === 'remove') {
      for (const cell of step.opened) {
        this.pieces.get(cell.row * side + cell.col)?.destroy()
        const scrap = this.add.text(center(cell.col), center(cell.row), '✉', { color:'#823c42', backgroundColor:'#fff2c4', fontSize:'42px' }).setOrigin(.5).setDepth(2)
        if (!this.reduced.matches) this.tweens.add({ targets: scrap, y: scrap.y - 22, duration: 260 })
      }
      if (this.reduced.matches) {
        this.time.delayedCall(step.opened.length ? 300 : 90, done)
        return
      }
      const targets = step.cells.map(cell => this.pieces.get(cell.row * side + cell.col)!)
      this.tweens.add({ targets, alpha: 0, scaleX: '*=0.65', scaleY: '*=0.65', duration: 200, onComplete: done })
      return
    }
    if (this.reduced.matches) {
      this.time.delayedCall(20, done)
      return
    }
    const motions = step.travel.map(({ from, to, tile }) => ({
      sprite: step.kind === 'refill' ? this.piece(tile, from) : this.pieces.get(from.row * side + from.col)!,
      from, to,
    }))
    this.tweens.addCounter({
      from: 0, to: 1, duration: step.kind === 'refill' || step.kind === 'fall' ? 260 : 180,
      ease: 'Sine.easeInOut',
      onUpdate: tween => {
        const t = tween.getValue() ?? 0
        for (const { sprite, from, to } of motions) {
          sprite.setPosition(center(from.col + (to.col - from.col) * t), center(from.row + (to.row - from.row) * t))
        }
      },
      onComplete: done,
    })
  }

  hint() {
    if (!this.ready || this.closed || !this.attempt.ready) return
    const pair = hint(this.attempt.board)
    if (pair) {
      if (this.attempt.spoonSelected) this.attempt.selectSpoon()
      this.paint(this.attempt.board, pair)
      this.show(this.attempt, this.attempt.firstMove ? 'Сдвинь ягодку во втором столбце на клетку вверх.' : 'Поменяй местами выделенные фишки.')
    }
  }

  selectSpoon() {
    if (!this.ready || this.closed || !this.attempt.ready) return
    this.attempt.selectSpoon()
    this.paint(this.attempt.board)
    this.show(this.attempt, this.attempt.spoonSelected ? 'Нажми на фишку в строке, которую хочешь очистить.' : 'Сдвинь фишку к соседней.')
  }

  close() {
    this.closed = true
    this.gesture?.close()
    if (this.ready) {
      this.time.removeAllEvents()
      this.tweens.killAll()
    }
  }

  private piece(tile: Ingredient, cell: Cell) {
    if (tile === 'berry') return this.add.image(center(cell.col), center(cell.row), 'strawberry').setDisplaySize(54, 54).setDepth(1)
    return this.add.text(center(cell.col), center(cell.row), icons[tile], {
      fontFamily: '"Segoe UI Emoji","Apple Color Emoji","Noto Color Emoji", sans-serif', fontSize: '44px',
    }).setOrigin(0.5).setDepth(1)
  }

  private paint(board: Board, highlight: Cell[] = []) {
    for (const child of [...this.children.list]) child.destroy()
    this.pieces.clear()
    for (let row = 0; row < side; row++) {
      for (let col = 0; col < side; col++) {
        const marked = highlight.some(cell => cell.row === row && cell.col === col)
        const fill = (row + col) % 2 ? 0xf5e9d0 : 0xfff4dd
        this.add.rectangle(center(col), center(row), tileSize - 4, tileSize - 4, marked ? 0xf9d4c6 : fill)
          .setStrokeStyle(marked ? 4 : 1, marked ? 0x8b2b48 : 0xc4ae8d)
        const tile = board[row][col]
        if (tile === 'drawer') {
          this.add.rectangle(center(col), center(row), tileSize - 7, tileSize - 7, 0xb18257).setStrokeStyle(4, 0x794f38)
          this.pieces.set(row * side + col, this.add.text(center(col), center(row), '▰', { fontSize:'34px', color:'#664226', backgroundColor:'#e4bd7d' }).setOrigin(.5))
        } else if (tile) this.pieces.set(row * side + col, this.piece(tile, { row, col }))
      }
    }
  }
}

export function mountBoard(parent: HTMLElement, attempt: CafeAttempt, show: ShowStep, strawberryImage: string) {
  const scene = new BoardScene(attempt, show, strawberryImage)
  // Phaser tears down on its next frame. Each attempt owns a separate mount.
  const mount = document.createElement('div')
  mount.style.height = '100%'
  parent.append(mount)
  const game = new Phaser.Game({
    type: Phaser.CANVAS, parent: mount, width: tileSize * side, height: tileSize * side,
    scene, backgroundColor: '#cfb997', banner: false, audio: { noAudio: true },
    input: { mouse: false, touch: false, keyboard: false }, autoFocus: false,
  })
  return {
    hint: () => scene.hint(),
    selectSpoon: () => scene.selectSpoon(),
    close() { scene.close(); game.destroy(true); mount.remove() },
  }
}
