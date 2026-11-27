import assert from 'node:assert/strict'
import test from 'node:test'
import { cookieCell, cookieVisible, initialTable, slide, noteCell, noteVisible } from '../src/domain/kitchen.ts'
import { kitchenRoute } from '../scripts/kitchen-route.mjs'
import { KitchenAttempt } from '../src/service/kitchen.ts'
import { bindGesture, swipeNeighbor } from '../src/adapter/gesture.ts'

const cell = (row, col) => ({ row, col })
const route = kitchenRoute.map(([r,c,dr,dc]) => [cell(r,c),cell(r+dr,c+dc)])

/** @Description У границы клетки поднос движется по основной оси жеста. Короткое пересечение границы оставляет его на месте. */
test(function kitchenSwipeUsesDistanceAcrossCellBoundary() {
  const from = cell(2, 1)
  const acrossLeftEdge = cell(2, 0)
  assert.deepEqual(swipeNeighbor(from, acrossLeftEdge, -0.04, 0.53, 4, 'slide'), cell(3, 1))
  assert.equal(swipeNeighbor(from, acrossLeftEdge, -0.04, 0.03, 4, 'slide'), undefined)
  assert.deepEqual(swipeNeighbor(from, acrossLeftEdge, -0.04, 0.53, 6, 'swap'), acrossLeftEdge)
})

/** @Description На столе семь предметов заданного размера. Сдвиг за любую часть подноса перемещает его целиком и обратим. */
test(function trayMovesFromEveryOccupiedCell() {
  const initial = initialTable()
  assert.equal(initial.length, 7)
  for (const row of [3]) {
    for (const col of [2, 3]) {
      const from = cell(row, col)
      const to = cell(row, col - 1)
      const moved = slide(initial, from, to)
      assert.deepEqual(moved, initial.map(p => p.kind === 'tray' ? { ...p, col: 1 } : p))
      assert.deepEqual(slide(moved, to, from), initial)
    }
  }
})

/** @Description Пустая клетка, препятствие у дальнего угла, край, диагональ и перелёт оставляют стол прежним. */
test(function blockedMovesPreserveTable() {
  const table = initialTable()
  for (const [from, to] of [
    [cell(0, 0), cell(0, 1)], [cell(2, 1), cell(1, 1)], [cell(3, 0), cell(3, 1)],
    [cell(1, 3), cell(2, 3)], [cell(1, 2), cell(0, 1)], [cell(1, 2), cell(1, 0)],
  ]) assert.equal(slide(table, from, to), table)
})

/** @Description После выхода поздний жест игнорируется, а новая попытка решается за 18 ходов и выдаёт результат однажды. */
test(function freshAttemptReleasesNoteOnce() {
  const old = new KitchenAttempt(1)
  old.move(...route[0])
  old.cancel()
  const abandoned = old.table
  assert.equal(old.move(...route[1]), undefined)
  assert.equal(old.table, abandoned)
  const fresh = new KitchenAttempt(2)
  assert.deepEqual(fresh.table, initialTable())
  for (const move of route.slice(0, -1)) {
    assert.equal(fresh.move(...move), undefined)
    assert.equal(noteVisible(fresh.table), false)
  }
  assert.equal(fresh.inspect(noteCell), undefined)
  fresh.move(...route.at(-1))
  assert.deepEqual(fresh.inspect(noteCell), { sceneId: 'kitchen', attemptId: 2 })
  assert.equal(noteVisible(fresh.table), true)
  assert.equal(fresh.inspect(noteCell), undefined)
  const solved = fresh.table
  assert.equal(fresh.move(cell(1, 3), cell(1, 2)), undefined)
  assert.equal(fresh.table, solved)
})

/** @Description Подсказка указывает стартовый ход. Сброс и повтор сдвига открывают то же печенье. */
test(function hintAndResetRestoreTheFirstMove() {
  const attempt = new KitchenAttempt(1)
  const start = attempt.table
  attempt.inspect(cookieCell)
  assert.equal(attempt.readingCookie, false)
  attempt.showHint()
  assert.equal(attempt.hint.kind, 'tray')
  assert.equal(attempt.table, start)
  attempt.move(...route[0])
  attempt.move(cell(3,1), cell(3,0))
  const shifted = attempt.table
  assert.ok(cookieVisible(shifted))
  attempt.showHint()
  assert.ok(attempt.hint)
  assert.equal(attempt.table, shifted)
  attempt.reset()
  assert.deepEqual(attempt.table, start)
  assert.equal(attempt.hint, undefined)
  attempt.move(...route[0])
  attempt.move(cell(3,1), cell(3,0))
  assert.deepEqual(attempt.table, shifted)
  attempt.inspect(cookieCell)
  const beforeScene = attempt.table
  attempt.move(...route[1])
  attempt.reset()
  assert.equal(attempt.readingCookie, true)
  attempt.returnToTable()
  assert.equal(attempt.table, beforeScene)
  attempt.inspect(cookieCell)
  assert.equal(attempt.cookiePacked, true)
  assert.equal(attempt.readingCookie, false)
  attempt.move(cell(3,0),cell(3,1))
  assert.equal(cookieVisible(attempt.table), false)
})

/** @Description Срабатывает короткий тап. Свайп, прерывание и отпускание после сброса не открывают сценку. */
test(function kitchenGestureSeparatesTapsFromInterruptedDrags(t) {
  for (const key of ['window', 'document']) {
    const previous = globalThis[key]
    globalThis[key] = new EventTarget()
    t.after(() => {
      if (previous === undefined) delete globalThis[key]
      else globalThis[key] = previous
    })
  }
  const canvas = Object.assign(new EventTarget(), {
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 400, height: 400 }),
    hasPointerCapture: () => false,
  })
  const taps = [], moves = []
  const gesture = bindGesture(canvas, 4, 'slide', () => true,
    (from, to) => moves.push([from, to]), (cell, distance) => taps.push({ cell, distance }))
  function pointer(type, x = 250, y = 350) {
    canvas.dispatchEvent(Object.assign(new Event(type), {
      pointerType: 'mouse', pointerId: 1, isPrimary: true, clientX: x, clientY: y,
      button: 0, buttons: type === 'pointerup' ? 0 : 1,
    }))
  }
  pointer('pointerdown')
  pointer('pointercancel')
  pointer('pointerup')
  pointer('pointerdown')
  pointer('pointermove', 270)
  pointer('pointerup')
  pointer('pointerdown')
  pointer('pointermove', 150)
  gesture.cancel()
  pointer('pointerup', 150)
  assert.deepEqual(taps, [])
  assert.deepEqual(moves, [])
  pointer('pointerdown')
  pointer('pointerup')
  pointer('pointerdown', 210, 310)
  pointer('pointerup', 210, 310)
  pointer('pointerdown')
  pointer('pointerup', 150)
  assert.deepEqual(taps.map(tap => tap.cell), [cookieCell, cookieCell])
  assert.equal(taps[0].distance, 0)
  assert.ok(Math.abs(taps[1].distance - Math.hypot(0.4, 0.4)) < 1e-12)
  assert.deepEqual(moves, [[cookieCell, cell(3, 1)]])
  gesture.close()
})
