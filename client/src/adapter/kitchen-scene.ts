import Phaser from 'phaser'
import { cookieCell, cookieVisible, kitchenSide, noteCell, noteVisible, type Piece } from '../domain/kitchen.ts'
import type { KitchenAttempt } from '../service/kitchen.ts'
import type { KitchenResult } from '../shared/attempt.ts'
import { bindGesture } from './gesture.ts'

const tile = 100
const cookieRadius = 30
const size = kitchenSide * tile

function drawPiece(g: Phaser.GameObjects.Graphics, piece: Piece) {
  const x = piece.col * tile + 8
  const y = piece.row * tile + 8
  const w = piece.width * tile - 16
  const h = piece.height * tile - 16
  const cx = x + w / 2
  const cy = y + h / 2
  switch (piece.kind) {
    case 'cup':
      g.lineStyle(7, 0xa56d4d).strokeCircle(x + w - 10, cy, 12)
      g.fillStyle(0xf0dbaf).fillCircle(cx - 4, cy, 29)
      g.fillStyle(0x946b46).fillCircle(cx - 4, cy, 22)
      break
    case 'spoons':
      g.fillStyle(0xc3b998).fillRoundedRect(x, y, w, h, 12)
      for (const dy of [-15, 15]) {
        g.fillStyle(0x73868a).fillEllipse(x + 31, cy + dy, 32, 19).fillRoundedRect(x + 40, cy + dy - 4, w - 53, 8, 4)
      }
      break
    case 'bottle':
      g.fillStyle(0x79a999).fillRoundedRect(x + 15, y + 27, w - 30, h - 30, 19)
      g.fillStyle(0xbd9168).fillRoundedRect(cx - 15, y + 6, 30, 30, 5)
      g.fillStyle(0xf9e6be).fillRect(x + 19, cy, w - 38, 26)
      break
    case 'tin':
      g.fillStyle(0xa44c51).fillRoundedRect(x, y, w, h, 12)
      g.lineStyle(3, 0xe8b799).strokeRoundedRect(x + 6, y + 6, w - 12, h - 12, 9)
      g.fillStyle(0xeec78c).fillCircle(cx, cy, 24)
      g.fillStyle(0x724a33)
      for (const [dx, dy] of [[-10, -7], [5, -13], [10, 4], [-5, 9]]) g.fillCircle(cx + dx, cy + dy, 3)
      break
    case 'tray':
      g.fillStyle(0x69857d).fillRoundedRect(x, y, w, h, 19)
      g.fillStyle(0xb7c8ac).fillRoundedRect(x + 13, y + 22, w - 26, h - 44, 13)
      g.lineStyle(2, 0xe8edce).strokeRoundedRect(x + 19, y + 28, w - 38, h - 56, 10)
      g.fillStyle(0x3d5853).fillRoundedRect(cx - 18, y + 7, 36, 7, 3)
        .fillRoundedRect(cx - 18, y + h - 14, 36, 7, 3)
      break
    case 'sugar':
      g.fillStyle(0xb88351).fillEllipse(cx, cy + 8, 71, 52)
      g.fillStyle(0xf0c886).fillEllipse(cx, cy - 5, 77, 29)
      g.lineStyle(3, 0xa86b3e).strokeEllipse(cx, cy - 5, 73, 26)
      g.fillStyle(0xbc894e).fillCircle(cx, cy - 20, 8)
      break
  }
}

export function mountKitchen(parent: HTMLElement, attempt: KitchenAttempt, solved: (result: KitchenResult) => void,
  changed: () => void, saucerImage: string) {
  const mount = document.createElement('div')
  parent.append(mount)
  let closed = false
  let gesture: ReturnType<typeof bindGesture> | undefined
  let paint: (() => void) | undefined
  const game = new Phaser.Game({
    type: Phaser.CANVAS, parent: mount, width: size, height: size, backgroundColor: '#cbb691',
    banner: false, audio: { noAudio: true }, autoFocus: false,
    input: { mouse: false, touch: false, keyboard: false },
    scene: { preload(this: Phaser.Scene) { this.load.image('saucer', saucerImage) }, create(this: Phaser.Scene) {
      if (closed) return
      const g = this.add.graphics()
      const saucer = this.add.image(0, 0, 'saucer').setDisplaySize(tile, tile)
      paint = () => {
        g.clear()
        for (let row = 0; row < kitchenSide; row++) {
          for (let col = 0; col < kitchenSide; col++) {
            g.fillStyle((row + col) % 2 ? 0xefddbc : 0xf7e8ce)
              .fillRoundedRect(col * tile + 2, row * tile + 2, tile - 4, tile - 4, 6)
          }
        }
        if (!attempt.cookiePacked && cookieVisible(attempt.table)) {
          const x = (cookieCell.col + 0.5) * tile
          const y = (cookieCell.row + 0.5) * tile
          g.fillStyle(0xa36335).fillCircle(x, y + 3, cookieRadius + 1)
          g.fillStyle(0xe6b875).fillCircle(x, y, cookieRadius)
          for (const [dx, dy] of [[-13, -8], [6, -16], [14, 4], [-5, 13], [0, -1]]) {
            g.fillStyle(0x774733).fillCircle(x + dx, y + dy, 4)
          }
        }
        for (const piece of attempt.table) {
          if (piece.kind === 'saucer') saucer.setDisplaySize(piece.width * tile, piece.height * tile).setPosition((piece.col + piece.width / 2) * tile, (piece.row + piece.height / 2) * tile)
          else drawPiece(g, piece)
          if (piece.kind === attempt.hint?.kind) {
            const x = piece.col * tile
            const y = piece.row * tile
            g.lineStyle(6, 0x863247).strokeRoundedRect(x + 6, y + 6, piece.width * tile - 12, piece.height * tile - 12, 19)
          }
        }
        if (noteVisible(attempt.table)) {
          const x = noteCell.col * tile + 15, y = noteCell.row * tile + 23
          g.fillStyle(0xab9475).fillRoundedRect(x + 2, y + 3, 69, 52, 3)
          g.fillStyle(0xfff1c5).fillRoundedRect(x, y, 69, 52, 3)
          g.fillStyle(0x9b6659).fillRect(x + 9, y + 12, 46, 3).fillRect(x + 9, y + 23, 31, 3).fillCircle(x + 51, y + 36, 7)
        }
      }
      paint()
      gesture = bindGesture(this.game.canvas, kitchenSide, 'slide', () => attempt.ready && !attempt.readingCookie, (from, to) => {
        const previous = attempt.table
        attempt.move(from, to)
        if (previous !== attempt.table) { paint?.(); changed() }
      }, (cell, distanceFromCenter) => {
        if (cell.row === cookieCell.row && cell.col === cookieCell.col && distanceFromCenter * tile > cookieRadius + 8) return
        const result = attempt.inspect(cell)
        if (result) solved(result)
        if (attempt.readingCookie) changed()
      })
    } },
  })
  return {
    hint() { attempt.showHint(); paint?.(); changed() },
    reset() { gesture?.cancel(); attempt.reset(); paint?.(); changed() },
    returnToTable() { attempt.returnToTable(); paint?.(); changed() },
    close() { closed = true; gesture?.close(); game.destroy(true); mount.remove() },
  }
}
