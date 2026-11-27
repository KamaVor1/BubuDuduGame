import { test } from 'node:test'
import assert from 'node:assert/strict'
import { IcingTrace } from '../src/adapter/baking.ts'
import { JourneySession } from '../src/adapter/journey.ts'

/** @Description При отпускании и отмене глазурь остаётся только на пройденных участках. Отдельные касания точек не завершают узор. */
test(function interruptedIcingKeepsOnlyTracedSections() {
  const trace = new IcingTrace()
  const start = { x: 50, y: 74 }, next = { x: 24, y: 48 }
  assert.equal(trace.start(next), false)
  trace.start(start)
  trace.move({ x: 40, y: 64 })
  trace.stop()
  assert.deepEqual(trace.path, [start])
  trace.start(start)
  trace.move({ x: 70, y: 70 })
  trace.move(next)
  assert.deepEqual(trace.tip, start)
  trace.start(start)
  trace.move(next)
  trace.stop()
  assert.deepEqual(trace.tip, next)
  assert.equal(trace.complete, false)
})

/** @Description После обрыва и посещения кофейни повтор выпечки отправляет исходную команду и показывает подтверждённый баланс. */
test(async function retriesBakingRewardWithOriginalAction() {
  const commands = [], views = []
  const saved = { stage: 'field', cookies: 2, backpack: [], bakingReward: true,
    kitchenNote: { order: 'Торт', latitudeWhole: '0', longitudeWhole: '0' } }
  const session = new JourneySession('link', view => views.push(view), async (_, request) => {
    commands.push(request.body)
    if (commands.length === 1) throw Error('Ответ потерян')
    return Response.json(saved)
  })
  const retry = session.sceneAction('baking', 1)
  await retry()
  assert.equal(views.at(-1).state, 'error')
  saved.cookies = 3
  saved.cafeOrder = { photoPieces: 6, strawberry: true, latitudeDigits: '1', longitudeDigits: '2' }
  await session.completeScene('cafe', 2)
  assert.deepEqual(views.at(-1), { state: 'ready', progress: saved })
  await retry()
  assert.notEqual(commands[0], commands[1])
  assert.equal(commands[0], commands[2])
  assert.deepEqual(views.at(-1), { state: 'ready', progress: saved })
})
