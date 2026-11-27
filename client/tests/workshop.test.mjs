import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Workshop, tracePath } from '../src/domain/workshop.ts'

/** @Description Четыре четверти оборота восстанавливают плитку, а новая попытка начинается с исходной раскладки. */
test(function rotationsRestoreInitialLayout() {
  const puzzle = new Workshop()
  const initial = new Workshop()
  puzzle.rotate(2)
  assert.notDeepEqual(puzzle.tiles[2], initial.tiles[2])
  for (let i = 0; i < 3; i++) puzzle.rotate(2)
  assert.deepEqual(puzzle.tiles, initial.tiles)
})

/** @Description Изолированная линия у конверта оставляет его закрытым, а подсказка указывает первый разрыв от лапки после каждого хода. */
test(function isolatedEnvelopeCannotCompletePath() {
  const puzzle = new Workshop()
  for (const expectedSide of [3, 4, 5]) {
    assert.equal(puzzle.advance(), false)
    puzzle.hint()
    assert.notEqual(puzzle.hintCell, null)
    const { route, side } = puzzle.lock
    assert.equal(side, expectedSide)
    for (const [i, cell] of route.entries()) {
      const dir = delta => [-side, 1, side, -1].indexOf(delta)
      const inlet = i ? dir(route[i - 1] - cell) : 3
      const outlet = i === route.length - 1 ? 1 : dir(route[i + 1] - cell)
      for (let n = 0; n < 4 && !(puzzle.tiles[cell].includes(inlet) && puzzle.tiles[cell].includes(outlet)); n++) puzzle.rotate(cell)
    }
    assert.deepEqual(tracePath(puzzle.tiles), { path: route, firstBreak: null, complete: true })
    assert.equal(puzzle.advance(), side < 5)
  }
})

/** @Description Путь, уходящий за край доски, заканчивается на граничной плитке. */
test(function offBoardPortStopsTrace() {
  const puzzle = new Workshop()
  puzzle.tiles[0] = [3, 0]
  assert.deepEqual(tracePath(puzzle.tiles), { path: [0], firstBreak: 0, complete: false })
})
