import test from 'node:test'
import assert from 'node:assert/strict'
import { clearRow, drawerCells, freshBoard, hint, matches, resolveMove, shuffleBoard, swap } from '../src/domain/board.ts'
import { CafeAttempt } from '../src/service/cafe.ts'

const fresh = () => new CafeAttempt({ sceneId: 'cafe', attemptId: 1 })
const cell = (row, col) => ({ row, col })

const firstPair = [cell(0, 1), cell(1, 1)]

/** @Description Только ряд по общей стороне открывает ящик. Каскад может открыть следующий ящик. */
test(function matchingOpensAdjacentDrawersOnce() {
  const game = fresh()
  const phases = [...game.move(...firstPair)]
  const waves = phases.filter(step => step.kind === 'remove')
  assert.deepEqual(waves[0].opened, [cell(1, 0)])
  assert.ok(waves.length > 1)
  for (const step of waves) {
    for (const drawer of step.opened) {
      assert.ok(step.cells.some(c => Math.abs(c.col - drawer.col) + Math.abs(c.row - drawer.row) === 1))
    }
  }
  assert.equal(game.fragments, 2)
  assert.equal(game.board.flat().filter(t => t === 'drawer').length, 3)
})

/** @Description Обмен с ящиком запрещён, обмен без ряда откатывается без находок. */
test(function lockedAndInvalidMovesPreserveBoard() {
  const game = fresh(), original = game.board
  for (const destination of [cell(1, 0), cell(0, 0), cell(1, 1)]) {
    assert.equal(game.move(cell(1, 1), destination), undefined)
  }
  assert.deepEqual([...game.move(cell(1, 1), cell(1, 2))].map(step => step.kind), ['swap', 'rollback'])
  assert.deepEqual(game.board, original)
  assert.equal(game.fragments, 0)
  assert.deepEqual(hint(game.board), firstPair)
})

/** @Description Фишка в центре пересечения горизонтального и вертикального ряда засчитывается один раз. */
test('Пересечение рядов', function crossCollectsCenterOnce() {
  const board = freshBoard().map(row => [...row])
  board[0][2] = 'lemon'
  for (const [row, col] of [[1, 2], [2, 1], [2, 3], [2, 4], [3, 2]]) board[row][col] = 'berry'
  const from = cell(2, 1), to = cell(2, 2)
  const exchanged = swap(board, from, to)
  assert.equal(matches(exchanged).length, 5)
  const steps = resolveMove(board, from, to, exchanged, () => 'cookie')
  steps.next()
  const remove = steps.next().value
  assert.deepEqual(remove.collected, Array(5).fill('berry'))
})


/** @Description Все пять клочков находятся обычными обменами. Сохранение выдаётся один раз после последнего. */
test(function findingAllFiveScrapsCompletesOnce() {
  const game = fresh(), found = new Set()
  let result
  for (let i = 0; i < 60 && game.ready; i++) {
    const steps = game.move(...hint(game.board))
    let phase = steps.next()
    while (!phase.done) {
      if (phase.value.kind === 'remove') for (const d of phase.value.opened) {
        assert.ok(!found.has(d.row * 6 + d.col))
        found.add(d.row * 6 + d.col)
      }
      for (const d of drawerCells) {
        if (!found.has(d.row * 6 + d.col)) assert.equal(game.board[d.row][d.col], 'drawer')
      }
      phase = steps.next()
    }
    assert.deepEqual(matches(game.board), [])
    assert.equal(game.fragments, found.size)
    result = phase.value
    if (found.size < 5) assert.equal(result, undefined)
  }
  assert.equal(found.size, 5)
  assert.deepEqual(result, game.identity)
  assert.equal(game.move(...firstPair), undefined)
  assert.equal(fresh().fragments, 0)
})

/** @Description Выход во время обмена отменяет результат. Новое поле снова содержит пять ящиков. */
test(function exitDuringMoveCancelsPendingSteps() {
  const game = fresh(), steps = game.move(...firstPair)
  assert.equal(steps.next().value.kind, 'swap')
  assert.equal(game.move(...firstPair), undefined)
  game.cancel()
  assert.deepEqual(steps.next(), { done: true, value: undefined })
  for (const d of drawerCells) assert.equal(fresh().board[d.row][d.col], 'drawer')
})

/** @Description Ряд из четырёх даёт ложку. Ложка очищает ингредиенты в строке, оставляя закрытый ящик на месте. */
test(function spoonClearsIngredientsAndPreservesDrawer() {
  const game = fresh()
  assert.equal(game.useSpoon(3), undefined)
  while (game.spoons === 0) Array.from(game.move(...hint(game.board)))
  game.selectSpoon()
  assert.equal(game.useSpoon(-1), undefined)
  const d = drawerCells.find(c => game.board[c.row][c.col] === 'drawer')
  const before = game.board[d.row]
  const steps = game.useSpoon(d.row)
  const removal = steps.next().value
  assert.deepEqual(removal.opened, [])
  assert.equal(removal.board[d.row][d.col], 'drawer')
  assert.deepEqual(removal.collected, before.filter(tile => tile !== 'drawer'))
  assert.equal(game.spoons, 0)
  assert.equal(game.useSpoon(d.row), undefined)
  Array.from(steps)
})

/** @Description Две пересекающиеся длинные линии в каскаде дают две ложки с однократным сбором общей фишки. */
test('Длинные линии в каскаде', function cascadeRewardsEachMaximalLine() {
  const board = freshBoard().map(row => [...row])
  for (let r = 1; r <= 3; r++) board[r][0] = 'cookie'
  const steps = clearRow(board, 0, () => 'cookie')
  assert.equal(steps.next().value.spoons, 0)
  assert.equal(steps.next().value.kind, 'refill')
  const wave = steps.next().value
  assert.equal(wave.spoons, 2)
  assert.equal(wave.collected.length, 9)
})


/** @Description Перемешивание при тупике даёт допустимый ход и сохраняет закрытые ящики и инвентарь. */
test(function deadlockPreservesDrawersAndYieldsMove() {
  const game = new CafeAttempt(fresh().identity, 'deadlock')
  const original = game.board
  assert.equal(hint(original), undefined)
  const steps = game.settle()
  assert.equal(steps.next().value.kind, 'shuffle')
  assert.equal(steps.next().done, true)
  assert.ok(game.ready)
  assert.equal(game.fragments, 0)
  assert.equal(game.spoons, 1)
  for (const board of [game.board, shuffleBoard(original, () => 0.99999)]) {
    assert.deepEqual(board.flat().sort(), original.flat().sort())
    for (const d of drawerCells) assert.equal(board[d.row][d.col], 'drawer')
    assert.deepEqual(matches(board), [])
    assert.ok(matches(swap(board, ...hint(board))).length >= 3)
  }
})
