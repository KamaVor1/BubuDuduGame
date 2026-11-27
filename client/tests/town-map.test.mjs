import assert from 'node:assert/strict'
import test from 'node:test'
import { mountTownMap } from '../src/adapter/town-map.ts'
import { mountLocationRoom } from '../src/adapter/location-room.ts'

/** @Description Кондитер по-разному отвечает на два вопроса, после любого ответа можно начать игру, а при повторном осмотре беседа не задерживает игрока. */
test(function witnessAnswersEitherQuestionFirst(t) {
  const nodes = new Map()
  function element(id) {
    if (!nodes.has(id)) nodes.set(id, Object.assign(new EventTarget(), {
      focus() {}, setAttribute() {}, removeAttribute() {}, click() { this.dispatchEvent(new Event('click')) },
    }))
    return nodes.get(id)
  }
  const previous = globalThis.document
  globalThis.document = { getElementById: element }
  t.after(() => { if (previous) globalThis.document = previous; else delete globalThis.document })
  const room = mountLocationRoom()
  for (const [first, second, clue] of [
    ['room-question','baker-answer','без шнурков'], ['baker-answer','room-question','Дуду нёс коробку'],
  ]) {
    let entered = 0
    room.show('cafe','personal-cafe',() => entered++)
    assert.equal(element('room-object').hidden,true)
    element(first).click()
    assert.ok(element('room-line').textContent.includes(clue))
    assert.equal(element(first).hidden,true)
    assert.equal(element(second).hidden,false)
    assert.equal(element('room-object').hidden,false)
    if (first === 'room-question') element(second).click()
    element('room-object').click()
    assert.equal(entered,1)
  }
  room.show('cafe','read-cafe-card',() => {})
  assert.equal(element('room-object').hidden,false)
  assert.equal(element('baker-answer').hidden,true)
  assert.equal(element('room-question').hidden,true)
})

/** @Description По дороге к очередной улике Бубу стоит на каждой развилке до выбора. Из боковой комнаты можно вернуться и продолжить путь. */
test(async function eachForkPausesAtItsJunctionAndResumes(t) {
  const nodes = new Map()
  function element(id) {
    if (!nodes.has(id)) {
      nodes.set(id, Object.assign(new EventTarget(), {
        hidden: false, style: {}, textContent: '', classList: { contains: () => false },
        setAttribute() {}, removeAttribute() {}, focus() {}, querySelectorAll: () => [],
        click() { this.dispatchEvent(new Event('click')) },
      }))
    }
    return nodes.get(id)
  }
  const previous = globalThis.document
  globalThis.document = { getElementById: element }
  t.after(() => { if (previous) globalThis.document = previous; else delete globalThis.document })
  const town = mountTownMap()
  for (const [current, next, entry, side, word] of [
    ['kitchen', 'cafe', 'personal-cafe', 'baking', 'пекарню'],
    ['cafe', 'photo', 'enter-photo', 'capsules', 'капсулу'],
    ['photo', 'kiosk', 'enter-kiosk', 'cinema', 'киносеанс'],
    ['park', 'workshop', 'enter-workshop', 'post', 'письмо'],
  ]) {
    town.update(current, next)
    let arrived = false
    const visit = () => town.enter(entry, () => { arrived = true })
    const walker = element('town-walker').style
    const start = { ...walker }
    await visit()
    assert.notDeepEqual(walker, start)
    const junction = { ...walker }
    assert.equal(element('fork-choice').hidden, false)
    assert.ok(element('fork-line').textContent.includes(word))
    assert.equal(arrived, false)
    if (side === 'baking') {
      const turn = 'enter-' + side
      element(turn).addEventListener('click', () => town.enter(turn, () => {}))
      element('fork-turn').click()
      assert.notDeepEqual(walker, junction)
      element('room-back').click()
      assert.deepEqual(walker, junction)
      await visit()
    } else {
      element('fork-continue').click()
    }
    assert.equal(element('fork-choice').hidden, true)
    assert.notDeepEqual(walker, junction)
    if (!element('baker-answer').hidden) element('baker-answer').click()
    element('room-object').click()
    assert.equal(arrived, true)
  }
})
