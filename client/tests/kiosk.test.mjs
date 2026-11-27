import { test } from 'node:test'
import assert from 'node:assert/strict'
import { KioskAttempt, melodies } from '../src/domain/kiosk.ts'
import { mountKiosk, mountClue } from '../src/adapter/kiosk-scene.ts'

/** @Description Образец нельзя вводить во время показа, ошибка и повтор сохраняют текущий раунд. */
test(function replayAndMistakeResetOnlyCurrentRound() {
  const attempt = new KioskAttempt()
  assert.equal(attempt.press(0), undefined)
  attempt.endSample()
  for (const key of [0, 2, 1]) attempt.press(key)
  assert.equal(attempt.round, 1)
  attempt.endSample()
  attempt.press(3)
  assert.equal(attempt.press(2), 'mistake')
  assert.equal(attempt.position, 0)
  attempt.press(3)
  attempt.replay()
  assert.deepEqual(attempt.melody, [3, 1, 0, 2])
  assert.equal(attempt.press(1), undefined)
  attempt.endSample()
  for (const melody of melodies.slice(1)) {
    attempt.endSample()
    for (const key of melody) attempt.press(key)
  }
  assert.equal(attempt.phase, 'complete')
  assert.equal(attempt.press(2), undefined)
})

function kioskScreen() {
  const flashes = []
  const keys = Array.from({ length: 4 }, (_, index) => Object.assign(new EventTarget(), {
    classList: { remove() {}, add() { flashes.push(index) } },
  }))
  const nodes = new Map()
  const scene = { querySelectorAll: () => keys, querySelector(selector) {
    if (!nodes.has(selector)) nodes.set(selector, Object.assign(new EventTarget(), { setAttribute() {} }))
    return nodes.get(selector)
  } }
  return { scene, keys, flashes }
}

/** @Description Без звука образец повторяется теми же вспышками, выход останавливает показ и ввод. */
test(function silentReplayStopsOnExit(t) {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const { scene, keys, flashes } = kioskScreen()
  const kiosk = mountKiosk(scene, () => assert.fail('Закрытая попытка завершилась'))
  function show() {
    t.mock.timers.tick(600)
    for (let i = 0; i < 3; i++) t.mock.timers.tick(650)
  }
  assert.ok(keys.every(key => key.disabled))
  show()
  assert.deepEqual(flashes, [0, 2, 1])
  assert.ok(keys.every(key => !key.disabled))
  const replay = scene.querySelector('#kiosk-repeat')
  replay.dispatchEvent(new Event('click'))
  show()
  assert.deepEqual(flashes, [0, 2, 1, 0, 2, 1])
  replay.dispatchEvent(new Event('click'))
  t.mock.timers.tick(600)
  kiosk.close()
  keys[0].dispatchEvent(new Event('click'))
  t.mock.timers.tick(5000)
  assert.deepEqual(flashes, [0, 2, 1, 0, 2, 1, 0])
})

/** @Description Последняя вспышка завершается до выдачи клавиши, двойной ввод не дублирует награду, выход отменяет её. */
test(function finalFlashFinishesOnceUnlessClosed(t) {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  for (const cancel of [true, false]) {
    const { scene, keys } = kioskScreen()
    let completions = 0
    const kiosk = mountKiosk(scene, () => completions++)
    for (const melody of melodies) {
      t.mock.timers.tick(600)
      for (const _ of melody) t.mock.timers.tick(650)
      for (const key of melody) keys[key].dispatchEvent(new Event('click'))
    }
    keys[2].dispatchEvent(new Event('click'))
    t.mock.timers.tick(369)
    assert.equal(completions, 0)
    if (cancel) kiosk.close()
    t.mock.timers.tick(1000)
    assert.equal(completions, cancel ? 0 : 1)
    if (!cancel) kiosk.close()
  }
})

/** @Description Расшифровка видна сразу, каждое прослушивание запускает выбранный файл с начала, выход ставит его на паузу. */
test(async function clueReadsAndReplaysSelectedRecording() {
  let played = 0, paused = 0
  const audio = { currentTime: 0, play() { return ++played === 1 ? Promise.reject(Error('offline')) : Promise.resolve() }, pause() { paused++ } }
  const nodes = { '#clue-audio': audio, '#play-clue': {}, '#clue-message': {}, '#clue-text': {}, '#clue-label': {} }
  const clue = { label: 'Личная запись', transcript: 'Я в парке!', recording: 'park.wav' }
  const card = mountClue({ querySelector: id => nodes[id] }, clue)
  assert.equal(nodes['#clue-text'].textContent, clue.transcript)
  assert.equal(audio.src, clue.recording)
  assert.equal(played, 0)
  for (let i = 0; i < 2; i++) {
    audio.currentTime = 2
    nodes['#play-clue'].onclick()
    assert.equal(audio.currentTime, 0)
    await Promise.resolve()
    assert.equal(nodes['#clue-message'].textContent, i === 0 ? 'Запись не открылась. Попробуй ещё раз.' : '')
  }
  card.close()
  assert.equal(played, 2)
  assert.equal(paused, 1)
})
