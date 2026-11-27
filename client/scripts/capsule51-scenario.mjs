import { findLabel } from '../src/adapter/houses.ts'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'

export async function aimCapsule(tab, index) {
  const from = await tab.point('#capsule-slots button:nth-child(' + (index === 1 ? 1 : 2) + ') img')
  const to = await tab.point('#capsule-slots button:nth-child(' + (index + 1) + ') img')
  assert.equal(await tab.evaluate('document.elementFromPoint(' + from.x + ',' + from.y + ').tagName'), 'IMG')
  await tab.input('down', from)
  await tab.input('move', to)
  await tab.input('up', to)
  await tab.tap(await tab.point('#claw-length', [.05, .5, .95][index]))
  assert.equal(await tab.evaluate('document.querySelectorAll("#capsule-slots button")[' + index + '].ariaPressed'), 'true')
}

export async function verifyCapsules({ browser, origin, openJourney, api, backend, wait, restart, seedLegacy }) {
  async function unlock(id) {
    await api(id, true)
    for (const sceneId of ['kitchen', 'cafe']) {
      const res = await fetch(backend + '/api/journeys/' + id + '/actions', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ type: 'completeScene', actionId: randomUUID(), sceneId, attemptId: '1' }),
      })
      assert.equal(res.status, 200)
    }
  }
  async function checkBag(tab, photo) {
    await tab.click('#open-backpack')
    await tab.click('#backpack-cards button')
    await tab.shown('#backpack-cards img')
    assert.match(await tab.evaluate('document.querySelector("#backpack-cards img").src'), new RegExp('capsule-' + photo))
    await tab.click('#leave-backpack')
  }
  const first = randomUUID(), second = randomUUID()
  const oldItems = ['Записка Дуду', 'Коробка с частями снимка', 'Клубника']
  const legacy = { introAction: randomUUID(), cookies: 1, backpack: oldItems,
    kitchenNote: { order: 'Торт', latitudeWhole: '-0', longitudeWhole: '+23' },
    cafeOrder: { photoPieces: 6, strawberry: true, latitudeDigits: '1', longitudeDigits: '2' } }
  for (const unlocked of [false, true]) {
    const id = randomUUID()
    if (unlocked) seedLegacy(id, { ...legacy, cookies: 0 })
    else await api(id, true)
    const before = await api(id)
    const tab = await openJourney(browser, origin, id)
    await tab.click('#enter-capsules')
    await tab.shown('#capsules-reason')
    assert.equal(await tab.evaluate('document.querySelector("#capsules-reason").textContent'),
      unlocked ? 'Чтобы открыть автомат, нужна одна печенька.' : 'Сначала открой фотобудку.')
    assert.equal(await tab.visible('#field'), true)
    assert.equal(await tab.visible('#capsule-house'), false)
    assert.equal(await tab.visible('#buy-capsules'), false)
    assert.match(await tab.evaluate('document.querySelector("#balance").textContent'), new RegExp('^' + before.cookies + ' '))
    await tab.visit(unlocked ? '#enter-photo' : '#enter-kitchen')
    await tab.shown(unlocked ? '#photo-scene' : '#personal-kitchen')
    assert.equal(tab.posts.length, 0)
    assert.deepEqual(await api(id), before)
    await tab.close()
  }
  seedLegacy(first, legacy)
  await unlock(second)
  const mouse = await openJourney(browser, origin, first)
  const rival = await openJourney(browser, origin, first)
  const phone = await openJourney(browser, origin, second, true)
  await mouse.click('#open-backpack')
  assert.equal(await mouse.evaluate('document.querySelector("#backpack-finds").textContent'), oldItems.map(findLabel).join(', '))
  await mouse.click('#leave-backpack')
  assert.equal(await mouse.evaluate('document.activeElement.id'), 'cafe-cell')
  assert.equal((await api(first)).cookies, 1)
  for (const tab of [mouse, rival, phone]) {
    await tab.visit('#enter-capsules')
    if (await tab.visible('#buy-capsules')) await tab.click('#buy-capsules')
    await tab.shown('#drop-capsule')
    await tab.click('#leave-capsules')
    assert.equal(await tab.evaluate('document.activeElement.id'), 'photo-cell')
    await tab.visit('#enter-capsules')
    await tab.shown('#drop-capsule')
  }
  assert.equal((await api(first)).cookies, 0)
  assert.equal((await api(second)).cookies, 1)
  await aimCapsule(mouse, 0)
  await aimCapsule(rival, 1)
  await aimCapsule(phone, 2)
  await mouse.send('Fetch.enable', { patterns: [{ urlPattern: '*/actions', requestStage: 'Response' }] })
  await mouse.click('#drop-capsule')
  const lost = await wait(() => mouse.paused.shift(), 'capsule response')
  await mouse.send('Fetch.failRequest', { requestId: lost.requestId, errorReason: 'ConnectionReset' })
  await mouse.send('Fetch.disable')
  await mouse.shown('#capsule-retry')
  await mouse.click('#leave-capsules')
  await mouse.visit('#enter-capsules')
  await rival.click('#drop-capsule')
  await mouse.click('#capsule-retry')
  await phone.click('#drop-capsule')
  for (const [tab, photo] of [[mouse, 'heart'], [rival, 'heart'], [phone, 'ride']]) {
    try {
      await tab.shown('#capsule-result img')
    } catch (error) {
      const state = await tab.evaluate('({message: document.querySelector("#capsule-message").textContent, focus: document.activeElement.id, screen: document.querySelector("main > section:not([hidden])")?.id})')
      throw Error(JSON.stringify({ photo, state, posts: tab.posts, progress: await api(tab === phone ? second : first) }), { cause: error })
    }
    assert.match(await tab.evaluate('document.querySelector("#capsule-result img").src'), new RegExp('capsule-' + photo))
    await tab.click('#leave-capsules')
    await checkBag(tab, photo)
    assert.equal(await tab.evaluate('document.activeElement.id'), 'photo-cell')
  }
  assert.equal(mouse.posts.at(-1), mouse.posts.at(-2))
  await restart()
  for (const [id, photo] of [[first, 'heart'], [second, 'ride']]) {
    const saved = await api(id)
    assert.equal(saved.cookies, id === first ? 0 : 1)
    assert.equal(saved.backpack.filter(item => item === 'Фотокапсула').length, 1)
    const reopened = await openJourney(browser, origin, id)
    await checkBag(reopened, photo)
    await reopened.close()
  }
  console.log('PASS capsule mouse, touch, personal links, competing claims, lost response, backpack and restart')
}
