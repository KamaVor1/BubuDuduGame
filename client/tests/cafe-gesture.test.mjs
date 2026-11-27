import assert from 'node:assert/strict'
import test from 'node:test'
import { swipeNeighbor } from '../src/adapter/gesture.ts'

const start = { row: 2, col: 2 }

/** @Description Короткий свайп, перелёт и небольшое отклонение вбок выбирают ближайшего соседа. */
test(function directedSwipesSelectOneNeighbor() {
  assert.deepEqual(swipeNeighbor(start, start, -0.31, 0.04), { row: 2, col: 1 })
  assert.deepEqual(swipeNeighbor(start, { row: 4, col: 2 }, 0.1, 2.1), { row: 3, col: 2 })
  assert.deepEqual(swipeNeighbor(start, { row: 1, col: 3 }, 0.21, -0.9), { row: 1, col: 2 })
})

/** @Description Тап с дрожанием, диагональ и движение наружу у края поля сохраняют раскладку. */
test(function ambiguousSwipesLeaveBoardAlone() {
  assert.equal(swipeNeighbor(start, start, 0.08, 0.05), undefined)
  assert.equal(swipeNeighbor(start, { row: 3, col: 3 }, 0.88, 0.93), undefined)
  const edge = { row: 0, col: 1 }
  assert.equal(swipeNeighbor(edge, edge, 0, -0.3), undefined)
})
