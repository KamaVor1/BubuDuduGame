import test from 'node:test'
import assert from 'node:assert/strict'
import { benches, gaps, park, parkHelp, ribbonTrails, scooterCrossing, upperPath } from '../src/domain/park.ts'
import { ParkAttempt } from '../src/service/park.ts'

/** @Description Между действиями проходит не больше четырёх секунд, ленты оставляют место для прыжка через воду и к снимку. */
test(function ribbonTrailsKeepTheChaseActiveAndCrossingsClear() {
  const crossings = [...gaps, scooterCrossing, { start: upperPath.mark, end: upperPath.end }]
  for (const [i, trail] of ribbonTrails.entries()) {
    assert.equal(trail.low, i % 2 === 1)
    assert.ok(crossings.every(c => trail.x + 70 < c.start - 122 || trail.x - 40 > c.end + 65))
  }
  const cues = [park.gateX, ...ribbonTrails.map(t => t.x), ...crossings.map(c => c.start), upperPath.photoX, park.finishX]
    .sort((a, b) => a - b)
  assert.ok(cues.slice(1).every((x, i) => (x - cues[i]) / park.speed <= 4))
})

const step = 1 / park.fps

function flight(heldMs) {
  const attempt = new ParkAttempt(1)
  let velocity = attempt.press(1, 1000, true)
  attempt.release(1, 1000 + heldMs)
  let y = park.groundY, apex = y, x = park.markX
  do {
    velocity += park.gravity * step
    y += velocity * step
    x += park.speed * step
    apex = Math.min(apex, y)
    velocity = attempt.velocityAfterStep(velocity, step)
  } while (y < park.groundY)
  return { apex, x }
}

/** @Description Короткого прыжка хватает для первой лужи, удержание поднимает Бубу выше и дальше. */
test(function jumpDurationChangesHeightAndTapClearsWater() {
  const tap = flight(0), hold = flight(500)
  assert.ok(tap.x > park.puddleEnd)
  assert.ok(hold.apex < 165)
  assert.ok(tap.apex - hold.apex > 40)
})

/** @Description У самоката помощь возвращает к ближайшей скамейке и снимается после пересечения дорожки. */
test(function scooterHelpEndsAfterCrossing() {
  const run = new ParkAttempt(1)
  run.passBench(scooterCrossing.bench)
  for (let i = 0; i < parkHelp.fallsBeforeOffer; i++) assert.equal(run.fall(), scooterCrossing.bench)
  assert.equal(run.helpAvailable, true)
  assert.equal(run.clearPassedGap(scooterCrossing.start), false)
  assert.equal(run.clearPassedGap(scooterCrossing.end), true)
  assert.equal(run.helpAvailable, false)
})

/** @Description При 15 кадрах в секунду шаги до нажатия остаются на земле, высота короткого прыжка совпадает с 60 кадрами. */
test(function catchUpFramePreservesTapHeight() {
  function trajectory(frameMs) {
    const attempt = new ParkAttempt(1)
    let y = 0, velocity = 0
    const samples = []
    function advance(time) {
      attempt.advanceTo(time, () => {
        velocity += park.gravity * step
        y = Math.min(0, y + velocity * step)
        if (y === 0) velocity = 0
        samples.push(y)
        velocity = attempt.velocityAfterStep(velocity, step)
      })
    }
    advance(0)
    for (let time = frameMs; time < 64; time += frameMs) advance(time)
    advance(64)
    velocity = attempt.press(1, 64, true)
    advance(67)
    advance(71)
    attempt.release(1, 71)
    for (let time = 71 + frameMs; time < 600; time += frameMs) advance(time)
    advance(600)
    return samples
  }
  const slow = trajectory(1000 / 15)
  assert.deepEqual(slow.slice(0, 3), [0, 0, 0])
  assert.ok(slow[3] < 0)
  assert.deepEqual(slow, trajectory(1000 / 60))
})

/** @Description Второй указатель и нажатие в воздухе не добавляют импульс и не обрывают удержание. */
test(function onlyActivePointerControlsOneJump() {
  const attempt = new ParkAttempt(3)
  assert.equal(attempt.press(1, 0, true), park.launchVelocity)
  assert.equal(attempt.press(2, 0, true), undefined)
  attempt.release(2, 0)
  assert.equal(attempt.velocityAfterStep(-380, step), -380)
  attempt.release(1, 20)
  assert.equal(attempt.velocityAfterStep(-365, step), park.cutVelocity)
  assert.equal(attempt.press(1, 40, false), undefined)
  assert.equal(attempt.press(1, 500, true), park.launchVelocity)
})

/** @Description Пауза завершает удержание, продолжение сохраняет прыжок и разрешает новый ввод после посадки. */
test(function pauseEndsHoldWithoutStartingAnotherJump() {
  const attempt = new ParkAttempt(4)
  attempt.press(7, 100, true)
  attempt.pause(105)
  assert.equal(attempt.velocityAfterStep(-380, step), -380)
  assert.equal(attempt.press(7, 900, true), undefined)
  attempt.resume()
  assert.equal(attempt.velocityAfterStep(-380, step), park.cutVelocity)
  assert.equal(attempt.press(7, 905, false), undefined)
  assert.equal(attempt.press(7, 2000, true), park.launchVelocity)
})

/** @Description Возврат к воротам очищает жест, отменённая попытка игнорирует последующие нажатия. */
test(function restartAndExitClearPointerState() {
  const attempt = new ParkAttempt(5)
  attempt.press(1, 10, true)
  attempt.reset()
  attempt.release(1, 30)
  assert.equal(attempt.press(2, 100, true), park.launchVelocity)
  attempt.cancel()
  attempt.resume()
  assert.equal(attempt.press(2, 200, true), undefined)
})

/** @Description До скамейки падение возвращает к воротам, после неё — к скамейке, сохраняя снимок. */
test(function fallRestoresLastBenchAndKeepsPhoto() {
  const run = new ParkAttempt(1)
  run.passBench(benches[0] - 1)
  assert.equal(run.fall(), park.gateX)
  run.collectPhoto()
  run.passBench(benches[1])
  assert.equal(run.falls, 0)
  assert.equal(run.fall(), benches[1])
  assert.equal(run.bonusPhoto, true)
})

/** @Description После повторных падений помощь ждёт решения, возврат во вкладку требует продолжения, облегчение тратится на один прыжок. */
test(function helpWaitsAndAppliesToOneGroundedPress() {
  const run = new ParkAttempt(3)
  run.fall()
  assert.equal(run.helpAvailable, false)
  for (let i = 1; i < parkHelp.fallsBeforeOffer; i++) run.fall()
  run.openHelp(50)
  assert.equal(run.press(1, 51, true), undefined)
  run.pause(60)
  run.chooseHelp(true)
  assert.equal(run.paused, true)
  run.resume()
  assert.equal(run.readingHelp, true)
  run.chooseHelp(false)
  assert.equal(run.helpArmed, false)
  run.openHelp(70)
  run.chooseHelp(true)
  assert.equal(run.press(1, 71, false), undefined)
  run.fall()
  assert.equal(run.helpArmed, true)
  assert.equal(run.press(1, 72, true), park.launchVelocity)
  assert.equal(run.helpArmed, false)
})

/** @Description Результат различает обе ветки и выдаётся один раз, выход отменяет устаревший финиш. */
test(function bowResultBelongsToActiveRun() {
  const lower = new ParkAttempt(1)
  assert.deepEqual(lower.finish(), { sceneId: 'park', attemptId: 1, bonusPhoto: false })
  assert.equal(lower.finish(), undefined)
  const upper = new ParkAttempt(2)
  upper.collectPhoto()
  upper.fall()
  assert.deepEqual(upper.finish(), { sceneId: 'park', attemptId: 2, bonusPhoto: true })
  const cancelled = new ParkAttempt(3)
  cancelled.cancel()
  assert.equal(cancelled.finish(), undefined)
  const fresh = new ParkAttempt(4)
  assert.equal(fresh.checkpoint, park.gateX)
  assert.equal(fresh.bonusPhoto, false)
  const seconds = (park.finishX - park.gateX) / park.speed
  assert.ok(seconds >= 100 && seconds <= 115)
})

/** @Description До посадки за последним разрывом помощь доступна повторно, после посадки предложение и выбранная помощь снимаются. */
test(function clearingLastGapRetiresHelp() {
  const run = new ParkAttempt(1)
  run.passBench(benches.at(-1))
  for (let i = 0; i < parkHelp.fallsBeforeOffer; i++) run.fall()
  run.openHelp(0)
  run.chooseHelp(true)
  run.press(1, 10, true)
  run.fall()
  assert.equal(run.clearPassedGap(gaps.at(-1).start - 1), false)
  assert.equal(run.helpAvailable, true)
  run.openHelp(20)
  run.chooseHelp(true)
  assert.equal(run.clearPassedGap(gaps.at(-1).end), true)
  assert.equal(run.helpAvailable, false)
  assert.equal(run.helpArmed, false)
})
