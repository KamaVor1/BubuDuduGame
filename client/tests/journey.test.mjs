import { test } from 'node:test'
import assert from 'node:assert/strict'
import { JourneySession } from '../src/adapter/journey.ts'
import { GameShell } from '../src/adapter/shell.ts'
import { KitchenAttempt } from '../src/service/kitchen.ts'
import { CafeAttempt } from '../src/service/cafe.ts'
import { ParkAttempt } from '../src/service/park.ts'
import { kitchenRoute } from '../scripts/kitchen-route.mjs'
import { cookieCell, noteCell } from '../src/domain/kitchen.ts'

const progress = stage => Response.json({ stage, cookies: 1, backpack: [] })

/** @Description Обе операции автомата после потери ответа повторяют исходную команду и принимают сохранённый снимок другой вкладки. */
test(async function capsuleRetriesKeepIdentityAndAcceptWinningSelection() {
  const saved = { stage: 'field', cookies: 0, backpack: [],
    kitchenNote: { order: 'Торт', latitudeWhole: '+1', longitudeWhole: '+2' },
    cafeOrder: { photoPieces: 6, strawberry: true, latitudeDigits: '0', longitudeDigits: '9' },
    openedHouses: ['capsules'] }
  const commands = [], views = []
  const session = new JourneySession('test', view => views.push(view), async (_, options) => {
    commands.push(options.body)
    if (commands.length % 2) throw Error('Потерян ответ')
    return Response.json(saved)
  })
  for (const photo of [undefined, 'heart']) {
    if (photo) Object.assign(saved, { souvenirs: { capsules: 'ride' }, backpack: ['Фотокапсула'] })
    const retry = session.houseAction(photo ? 'claimSouvenir' : 'openHouse', photo ? { houseId: 'capsules', choiceId: photo } : { houseId: 'capsules' }, () => true)
    await retry()
    assert.equal(views.at(-1).state, 'error')
    await retry()
    assert.deepEqual(views.at(-1), { state: 'ready', progress: saved })
    assert.equal(commands.at(-1), commands.at(-2))
  }
  assert.notEqual(JSON.parse(commands[0]).actionId, JSON.parse(commands[2]).actionId)
})

/** @Description Старая личная ссылка открывает только собранные предметы. Просмотр карточек и переигровка кофейни сохраняют бланк и рюкзак. */
test(async function revisitsOnlyEarnedKeepsakesFromSavedField(t) {
  const saved = { stage: 'field', cookies: 1, backpack: ['Записка Дуду'],
    kitchenNote: { order: 'Торт', latitudeWhole: '-0', longitudeWhole: '+007' } }
  const requests = []
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    requests.push([url, options.method || 'GET'])
    return Response.json(saved)
  })
  const cards = [
    ['kitchen-memory', 'kitchen-note', 'note-title', 'leave-note'],
    ['read-cafe-card', 'cafe-card', 'cafe-card-title', 'leave-card'],
    ['read-photo-card', 'ticket-back', 'ticket-title', 'leave-ticket'],
    ['read-kiosk-card', 'kiosk-card', 'key-title', 'leave-key'],
    ['read-park-card', 'park-card', 'bow-title', 'leave-bow'],
    ['read-workshop-card', 'envelope-card', 'envelope-title', 'leave-envelope'],
  ]
  for (const complete of [false, true]) {
    if (complete) Object.assign(saved, {
      cookies: 2, backpack: [...saved.backpack, 'Клубника', 'Клавиша', 'Бант', 'Конверт'],
      cafeOrder: { photoPieces: 6, strawberry: true, latitudeDigits: '0', longitudeDigits: '9' },
      photoTicket: { latitudeDigits: '1', longitudeDigits: '8' },
      kioskKey: { latitudeDigits: '2', longitudeDigits: '7' },
      parkBow: { latitudeDigits: '3', longitudeDigits: '6' },
      workshopEnvelope: { latitudeDigits: '4', longitudeDigits: '5' },
    })
    const { node, click } = setupScreen(t)
    let win
    new GameShell(identity => new CafeAttempt(identity), (_, attempt, display) => {
      win = () => display(attempt, '', attempt.identity)
      return { close() {} }
    }, null, null, null, null, 'old-link')
    await new Promise(resolve => setImmediate(resolve))
    for (const [entry, card, title, back] of cards) {
      if (!complete && entry !== 'kitchen-memory') {
        assert.equal(node(entry).hidden, true)
        click(entry)
        assert.equal(node(card).hidden, true)
        continue
      }
      assert.equal(node(entry).hidden, false)
      click(entry)
      assert.equal(document.activeElement, node(title))
      assert.equal(node(card).hidden, false)
      assert.equal(node('field').hidden, true)
      click(back)
      assert.equal(node('field').hidden, false)
      assert.equal(document.activeElement, node(entry))
    }
    assert.equal(win, undefined)
    if (!complete) {
      assert.equal(node('personal-cafe').hidden, false)
      assert.equal(node('latitude').textContent, '-x,□□□□□')
      assert.equal(node('longitude').textContent, '+y07,□□□□□')
      assert.equal(node('balance').textContent, '1 печенька')
    }
    if (complete) {
      click('read-cafe-card')
      click('replay-cafe')
      win()
      click('leave')
      click('read-order')
      assert.equal(node('order-form').hidden, false)
      assert.equal(node('latitude').textContent, '-0,01234')
      assert.equal(node('longitude').textContent, '+007,98765')
      assert.equal(node('balance').textContent, '2 печеньки')
    }
  }
  assert.deepEqual(requests, Array(2).fill(['/api/journeys/old-link', 'GET']))
})

/** @Description При потере ответа повтор открывает полный бланк, а возвращение и переигровка сохраняют нули, баланс и находки. */
test(async function workshopRestoresConfirmedEnvelope(t) {
  const saved = { stage: 'field', cookies: 2, backpack: ['Бант'],
    kitchenNote: { order: 'Торт', latitudeWhole: '-0', longitudeWhole: '+37' },
    cafeOrder: { photoPieces: 6, strawberry: true, latitudeDigits: '1', longitudeDigits: '0' },
    photoTicket: { latitudeDigits: '0', longitudeDigits: '4' },
    kioskKey: { latitudeDigits: '2', longitudeDigits: '0' },
    parkBow: { latitudeDigits: '0', longitudeDigits: '1' } }
  const posts = []
  t.mock.method(globalThis, 'fetch', async (_, options) => {
    if (options.body) {
      posts.push(options.body)
      if (posts.length === 1) {
        saved.workshopEnvelope = { latitudeDigits: '0', longitudeDigits: '0' }
        saved.backpack.push('Конверт')
        throw Error('Потерян ответ')
      }
      if (posts.length === 2) return Response.json({ ...saved, workshopEnvelope: { latitudeDigits: 0, longitudeDigits: '0' } })
    }
    return Response.json(saved)
  })
  const settle = () => new Promise(resolve => setImmediate(resolve))
  async function load() {
    const screen = setupScreen(t)
    const attempts = []
    new GameShell(null, null, null, null, null, null, 'test', null, null, null, null, (_, open) => {
      attempts.push(open)
      return { close() {} }
    })
    await settle()
    return { ...screen, attempts }
  }
  const { node, click, attempts } = await load()
  click('enter-workshop')
  click('leave-workshop')
  click('enter-workshop')
  attempts[0]()
  assert.deepEqual(posts, [])
  attempts[1]()
  await settle()
  for (let retry = 0; retry < 2; retry++) {
    assert.equal(node('workshop-retry').hidden, false)
    assert.equal(document.activeElement, node('workshop-retry'))
    assert.equal(node('workshop-message').textContent, 'Не удалось сохранить конверт.')
    assert.equal(node('leave-workshop').hidden, true)
    assert.equal(node('workshop-scene').hidden, false)
    assert.equal(node('envelope-card').hidden, true)
    assert.equal(node('latitude').textContent, '-x,1020□')
    click('workshop-retry')
    await settle()
  }
  assert.equal(JSON.parse(posts[0]).sceneId, 'workshop')
  assert.deepEqual(posts, Array(3).fill(posts[0]))
  assert.equal(node('envelope-card').hidden, false)
  assert.equal(node('envelope-latitude').textContent, '-0,10200')
  assert.equal(node('envelope-longitude').textContent, '+37,04010')
  const restored = await load()
  assert.equal(restored.node('workshop-cell').attributes.get('aria-current'), 'location')
  restored.click('read-workshop-card')
  restored.click('replay-workshop')
  restored.attempts[0]()
  assert.equal(restored.node('envelope-card').hidden, false)
  assert.equal(restored.node('latitude').textContent, '-0,10200')
  assert.equal(restored.node('longitude').textContent, '+37,04010')
  assert.equal(restored.node('balance').textContent, '2 печеньки')
  assert.equal(posts.length, 3)
})

/** @Description Фотобудка требует коробку, закрывает попытку при выходе и сохраняет личные находки. */
test(async function photoUsesLocalAttemptsAfterCafeReward(t) {
  const saved = { stage: 'field', cookies: 2, backpack: ['Коробка с частями снимка'],
    kitchenNote: { order: 'Торт', latitudeWhole: '12', longitudeWhole: '34' } }
  const calls = []
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    calls.push(options.method || 'GET')
    return Response.json(saved)
  })
  for (const unlocked of [false, true]) {
    if (unlocked) saved.cafeOrder = { photoPieces: 6, strawberry: true, latitudeDigits: '1', longitudeDigits: '2' }
    const { node, click } = setupScreen(t)
    let opened = 0, closed = 0
    new GameShell(null, null, null, null, null, null, 'test', () => {
      opened++
      return { close() { closed++ } }
    })
    await new Promise(resolve => setImmediate(resolve))
    assert.equal(node('enter-photo').hidden, !unlocked)
    click('enter-photo')
    if (!unlocked) {
      assert.equal(opened, 0)
      continue
    }
    for (const attempt of [1, 2]) {
      click('enter-photo')
      assert.equal(opened, attempt)
      assert.equal(node('photo-scene').hidden, false)
      click('leave-photo')
      assert.equal(closed, attempt)
      assert.equal(document.activeElement, node('enter-photo'))
      assert.equal(node('field').hidden, false)
      assert.match(node('box-contents').textContent, /разорванный снимок/)
      assert.equal(node('balance').textContent, '2 печеньки')
      assert.equal(node('read-cafe-card').hidden, false)
    }
  }
  assert.deepEqual(calls, ['GET', 'GET'])
})

/** @Description После потери ответа активная победа повторяется той же командой, а поле, бланк и карточка восстанавливаются по ссылке. */
test(async function cafeWinRetriesOnceAndRestoresReward(t) {
  const kitchen = { stage: 'field', cookies: 1, backpack: ['Записка Дуду'],
    kitchenNote: { order: 'Торт', latitudeWhole: '-0', longitudeWhole: '+23' } }
  const earned = { ...kitchen, cookies: 2, backpack: [...kitchen.backpack, 'Коробка с частями снимка', 'Клубника'],
    cafeOrder: { photoPieces: 6, strawberry: true, latitudeDigits: '0', longitudeDigits: '8' } }
  const posts = []
  let persisted = kitchen
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    if (!options.body) return Response.json(persisted)
    posts.push(options.body)
    persisted = earned
    if (posts.length === 1) throw Error('response lost')
    return Response.json(earned)
  })
  const settle = () => new Promise(resolve => setImmediate(resolve))
  async function open() {
    const screen = setupScreen(t)
    const wins = []
    new GameShell(identity => new CafeAttempt(identity), (parent, attempt, show) => {
      wins.push(() => show(attempt, '', attempt.identity))
      return { close() {} }
    }, null, null, null, null, 'test')
    await settle()
    return { ...screen, wins }
  }

  const first = await open()
  assert.equal(first.node('kitchen-cell').attributes.get('aria-current'), 'location')
  first.click('personal-cafe')
  first.click('leave')
  first.click('personal-cafe')
  first.wins[0]()
  assert.equal(posts.length, 0)
  first.wins[1]()
  first.wins[1]()
  await settle()
  assert.equal(first.node('cafe-retry').hidden, false)
  assert.equal(document.activeElement, first.node('cafe-retry'))
  assert.equal(first.node('message').textContent, 'Не удалось сохранить находку.')
  assert.equal(first.node('leave').hidden, true)
  assert.equal(first.node('cafe').hidden, false)
  assert.equal(first.node('field').hidden, true)
  first.click('cafe-retry')
  first.click('cafe-retry')
  await settle()
  assert.equal(posts.length, 2)
  assert.equal(posts[0], posts[1])
  assert.equal(JSON.parse(posts[0]).sceneId, 'cafe')
  assert.equal(first.node('cafe-card').hidden, false)
  first.click('leave-card')
  for (const reload of [false, true]) {
    const screen = reload ? await open() : first
    const { node, click, wins } = screen
    assert.match(node('balance').textContent, /^2 печеньки/)
    assert.match(node('box-contents').textContent, /разорванный снимок/)
    assert.equal(node('photo-status').textContent, 'Открыта')
    assert.equal(node('cafe-cell').attributes.get('aria-current'), 'location')
    assert.equal(node('kitchen-cell').attributes.has('aria-current'), false)
    assert.equal(node('kitchen-location').hidden, true)
    assert.equal(node('cafe-location').hidden, false)
    click('read-order')
    assert.equal(node('latitude').textContent, '-x,0□□□□')
    assert.equal(node('longitude').textContent, '+y3,8□□□□')
    click('leave-note')
    click('read-cafe-card')
    assert.equal(node('cafe-card').hidden, false)
    assert.equal(node('card-latitude').textContent, '-x,0□□□□')
    assert.equal(node('card-longitude').textContent, '+y3,8□□□□')
    assert.equal(node('cafe').hidden, true)
    click('replay-cafe')
    assert.equal(node('cafe-card').hidden, true)
    assert.equal(node('cafe').hidden, false)
    wins.at(-1)()
    click('leave')
    assert.equal(document.activeElement, node('read-cafe-card'))
    assert.equal(posts.length, 2)
    assert.equal(node('field').hidden, false)
  }
})

/** @Description При обрыве переворот повторяется с прежней командой, карточка восстанавливается из сохранения и открывает киоск. */
test(async function photoFlipRestoresCardAndUnlocksKiosk(t) {
  const saved = { stage: 'field', cookies: 2, backpack: ['Коробка с частями снимка'],
    kitchenNote: { order: 'Торт', latitudeWhole: '-0', longitudeWhole: '+007' },
    cafeOrder: { photoPieces: 6, strawberry: true, latitudeDigits: '0', longitudeDigits: '8' } }
  const posts = []
  const settle = () => new Promise(resolve => setImmediate(resolve))
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    if (options.body) {
      posts.push(options.body)
      saved.photoTicket = { latitudeDigits: '4', longitudeDigits: '0' }
      if (posts.length === 1) throw Error('Потерян ответ')
    }
    return Response.json(saved)
  })
  async function open() {
    const screen = setupScreen(t), flips = []
    new GameShell(null, null, null, null, null, null, 'test', (_, onFlip) => {
      flips.push(onFlip)
      return { close() {} }
    }, () => ({ close() {} }))
    await settle()
    return { ...screen, flips }
  }
  const first = await open()
  first.click('enter-photo')
  first.click('leave-photo')
  first.click('enter-photo')
  first.flips[0]()
  assert.equal(posts.length, 0)
  first.flips[1]()
  await settle()
  assert.equal(first.node('ticket-back').hidden, true)
  assert.equal(first.node('photo-retry').hidden, false)
  assert.equal(document.activeElement, first.node('photo-retry'))
  assert.equal(first.node('ticket-saving').textContent, 'Не удалось сохранить обрывок.')
  assert.equal(first.node('leave-photo').hidden, true)
  assert.equal(first.node('photo-scene').hidden, false)
  first.click('photo-retry')
  await settle()
  assert.equal(posts.length, 2)
  assert.equal(posts[0], posts[1])
  assert.equal(JSON.parse(posts[0]).sceneId, 'photo')
  assert.equal(first.node('ticket-back').hidden, false)
  first.click('leave-ticket')
  for (const reload of [false, true]) {
    const { click, node, flips } = reload ? await open() : first
    assert.equal(node('photo-cell').attributes.get('aria-current'), 'location')
    assert.equal(node('photo-location').hidden, false)
    click('read-photo-card')
    assert.equal(node('ticket-latitude').textContent, '-x,04□□□')
    assert.equal(node('ticket-longitude').textContent, '+y07,80□□□')
    click('replay-photo')
    flips.at(-1)()
    assert.equal(node('ticket-back').hidden, false)
    click('leave-ticket')
    click('enter-kiosk')
    assert.equal(node('music-kiosk').hidden, false)
    click('leave-kiosk')
    assert.equal(node('field').hidden, false)
    assert.equal(node('music-kiosk').hidden, true)
  }
  assert.equal(posts.length, 2)
})

/** @Description Только действующая попытка сохраняет клавишу, повтор использует ту же команду, а переигровка и посещение парка сохраняют баланс. */
test(async function kioskKeyRestoresAfterLostResponseAndReload(t) {
  const saved = { stage: 'field', cookies: 2, backpack: ['Билет в музыкальный киоск'],
    kitchenNote: { order: 'Торт', latitudeWhole: '-0', longitudeWhole: '+007' },
    cafeOrder: { photoPieces: 6, strawberry: true, latitudeDigits: '0', longitudeDigits: '8' },
    photoTicket: { latitudeDigits: '4', longitudeDigits: '0' } }
  const posts = []
  const settle = () => new Promise(resolve => setImmediate(resolve))
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    if (options.body) {
      posts.push(options.body)
      if (!saved.kioskKey) saved.backpack.push('Клавиша')
      saved.kioskKey = { latitudeDigits: '0', longitudeDigits: '5' }
      if (posts.length === 1) throw Error('Потерян ответ')
    }
    return Response.json(saved)
  })
  async function open() {
    const screen = setupScreen(t)
    const wins = []
    new GameShell(null, null, id => new ParkAttempt(id), () => ({ close() {} }),
      null, null, 'test', null, (_, complete) => {
        wins.push(complete)
        return { close() {} }
      })
    await settle()
    return { ...screen, wins }
  }
  const first = await open()
  assert.equal(first.node('personal-park').hidden, true)
  first.click('enter-kiosk')
  first.click('leave-kiosk')
  first.click('enter-kiosk')
  first.wins[0]()
  assert.equal(posts.length, 0)
  first.wins[1]()
  first.wins[1]()
  await settle()
  assert.equal(first.node('kiosk-card').hidden, true)
  assert.equal(first.node('kiosk-retry').hidden, false)
  assert.equal(document.activeElement, first.node('kiosk-retry'))
  assert.equal(first.node('kiosk-phase').textContent, 'Не удалось сохранить клавишу.')
  assert.equal(first.node('leave-kiosk').hidden, true)
  assert.equal(first.node('music-kiosk').hidden, false)
  first.click('kiosk-retry')
  await settle()
  assert.equal(first.node('kiosk-card').hidden, false)
  assert.equal(posts.length, 2)
  assert.equal(posts[0], posts[1])
  assert.equal(JSON.parse(posts[0]).sceneId, 'kiosk')
  first.click('leave-key')
  const { click, node, wins } = await open()
  assert.equal(node('latitude').textContent, '-x,040□□')
  assert.equal(node('longitude').textContent, '+y07,805□□')
  assert.equal(node('balance').textContent, '2 печеньки')
  assert.equal(node('kiosk-cell').attributes.get('aria-current'), 'location')
  click('read-kiosk-card')
  click('replay-kiosk')
  wins[0]()
  assert.equal(node('kiosk-card').hidden, false)
  click('leave-key')
  click('personal-park')
  assert.equal(node('park').hidden, false)
  click('leave-park')
  assert.equal(document.activeElement, node('personal-park'))
  assert.equal(posts.length, 2)
})

/** @Description При конфликте киоск теряет билет, поле снова показывает закрытый домик и скрывает вход. */
test(async function kioskConflictRestoresClosedLabels(t) {
  const field = { stage: 'field', cookies: 2, backpack: [],
    kitchenNote: { order: 'Торт', latitudeWhole: '+0', longitudeWhole: '+0' },
    cafeOrder: { photoPieces: 6, strawberry: true, latitudeDigits: '0', longitudeDigits: '0' } }
  t.mock.method(globalThis, 'fetch', async (_, options) => options.body
    ? Response.json(field, { status: 409 })
    : Response.json({ ...field, photoTicket: { latitudeDigits: '0', longitudeDigits: '0' } }))
  const { node, click } = setupScreen(t)
  let win
  new GameShell(null, null, null, null, null, null, 'test', null, (_, complete) => {
    win = complete
    return { close() {} }
  })
  await new Promise(resolve => setImmediate(resolve))
  assert.equal(node('kiosk-status').textContent, 'Открыт')
  click('enter-kiosk')
  win()
  await new Promise(resolve => setImmediate(resolve))
  assert.equal(node('kiosk-name').textContent, 'Музыкальный киоск')
  assert.equal(node('kiosk-status').textContent, 'После фотобудки')
  assert.equal(node('enter-kiosk').hidden, true)
  assert.equal(node('field').hidden, false)
})

/** @Description Бант и самостоятельный снимок открываются после подтверждения активного забега и остаются доступны при возвращении. */
test(async function parkRewardsSurviveRetriesAndReplays(t) {
  const saved = { stage: 'field', cookies: 2, backpack: ['Клавиша'],
    kitchenNote: { order: 'Торт', latitudeWhole: '-0', longitudeWhole: '+007' },
    cafeOrder: { photoPieces: 6, strawberry: true, latitudeDigits: '1', longitudeDigits: '2' },
    photoTicket: { latitudeDigits: '3', longitudeDigits: '4' },
    kioskKey: { latitudeDigits: '5', longitudeDigits: '6' } }
  const posts = []
  t.mock.method(globalThis, 'fetch', async (_url, options) => {
    if (options.body) {
      posts.push(options.body)
      const command = JSON.parse(options.body)
      assert.equal(command.sceneId, 'park')
      if (!saved.parkBow) {
        saved.parkBow = { latitudeDigits: '0', longitudeDigits: '8' }
        saved.backpack.push('Бант')
      }
      if (command.bonusPhoto && !saved.backpack.includes('Бонусный снимок')) saved.backpack.push('Бонусный снимок')
      if (posts.length === 2) throw Error('Потерян ответ')
    }
    return Response.json(saved)
  })
  const settle = () => new Promise(resolve => setImmediate(resolve))
  async function open() {
    const screen = setupScreen(t)
    const runs = []
    new GameShell(null, null, id => new ParkAttempt(id), (_parent, attempt, _pause, display) => {
      runs.push(bonusPhoto => display({ sceneId: 'park', attemptId: attempt.attemptId, bonusPhoto }))
      return { close() {} }
    }, null, null, 'test', undefined, undefined, undefined, { image: '/park-photo.jpg', description: 'Пикник' })
    await settle()
    return { ...screen, runs }
  }
  const { node, click, runs } = await open()
  click('personal-park')
  click('leave-park')
  click('personal-park')
  runs[0](true)
  assert.equal(posts.length, 0)
  runs[1](false)
  runs[1](true)
  await settle()
  assert.equal(posts.length, 1)
  assert.equal(JSON.parse(posts[0]).bonusPhoto, false)
  assert.equal(node('park-card').hidden, false)
  assert.equal(node('bow-latitude').textContent, '-x,1350□')
  click('leave-bow')
  assert.equal(node('read-bonus-photo').hidden, true)
  click('read-bonus-photo')
  assert.equal(node('bonus-photo-image').src, undefined)
  assert.equal(node('personal-park').hidden, true)
  click('read-park-card')
  click('replay-park')
  runs[2](true)
  await settle()
  assert.equal(node('park-card').hidden, true)
  assert.equal(node('park-save-retry').hidden, false)
  assert.equal(document.activeElement, node('park-save-retry'))
  assert.equal(node('park-status').textContent, 'Не удалось сохранить находки.')
  assert.equal(node('leave-park').hidden, true)
  assert.equal(node('park').hidden, false)
  click('park-save-retry')
  click('park-save-retry')
  await settle()
  assert.equal(posts.length, 3)
  assert.equal(posts[1], posts[2])
  assert.equal(JSON.parse(posts[1]).bonusPhoto, true)
  for (const upper of [true, false]) {
    click('replay-park')
    runs.at(-1)(upper)
    await settle()
    assert.equal(node('park-card').hidden, false)
  }
  const restored = await open()
  assert.equal(restored.node('park-cell').attributes.get('aria-current'), 'location')
  assert.equal(restored.node('workshop-name').textContent, 'Мастерская')
  assert.equal(restored.node('workshop-status').textContent, 'Открыта')
  assert.equal(restored.node('balance').textContent, '2 печеньки')
  assert.equal(restored.node('bonus-photo-image').src, undefined)
  restored.click('read-bonus-photo')
  assert.equal(document.activeElement, restored.node('bonus-title'))
  assert.equal(restored.node('bonus-photo-card').hidden, false)
  assert.equal(restored.node('bonus-photo-image').src, '/park-photo.jpg')
  assert.equal(restored.node('bonus-photo-image').alt, 'Пикник')
  restored.click('leave-bonus-photo')
  restored.click('read-order')
  assert.equal(restored.node('latitude').textContent, '-x,1350□')
  assert.equal(restored.node('longitude').textContent, '+y07,2468□')
})

/** @Description При конфликте на финише парк закрывается, а поле отражает фактический прогресс ссылки. */
test(async function lockedParkFinishRestoresField(t) {
  const { node, click } = setupScreen(t)
  const progress = { stage: 'field', cookies: 2, backpack: [],
    kitchenNote: { order: 'Торт', latitudeWhole: '-0', longitudeWhole: '+007' },
    cafeOrder: { photoPieces: 6, strawberry: true, latitudeDigits: '1', longitudeDigits: '2' },
    photoTicket: { latitudeDigits: '3', longitudeDigits: '4' } }
  const digit = { latitudeDigits: '5', longitudeDigits: '6' }
  t.mock.method(globalThis, 'fetch', async (_url, options) => options.body
    ? Response.json(progress, { status: 409 }) : Response.json({ ...progress, kioskKey: digit }))
  let finish
  new GameShell(null, null, id => new ParkAttempt(id), (_parent, attempt, _pause, display) => {
    finish = () => display({ sceneId: 'park', attemptId: attempt.attemptId, bonusPhoto: true })
    return { close() {} }
  }, null, null, 'test')
  await new Promise(resolve => setImmediate(resolve))
  click('personal-park')
  finish()
  await new Promise(resolve => setImmediate(resolve))
  assert.equal(node('park').hidden, true)
  assert.equal(node('park-card').hidden, true)
  assert.equal(node('field').hidden, false)
  assert.equal(node('personal-park').hidden, true)
  assert.equal(node('enter-kiosk').hidden, false)
  assert.equal(node('workshop-name').textContent, 'Мастерская')
})

function setupScreen(t) {
  const nodes = new Map()
  function node(id) {
    if (!nodes.has(id)) {
      const el = Object.assign(new EventTarget(), {
        hidden: true, style: {}, focus() { document.activeElement = this }, click() { this.dispatchEvent(new Event('click')) },
        querySelectorAll: () => [], closest: () => null,
        attributes: new Map(), setAttribute(key, value) { this.attributes.set(key, value) },
        removeAttribute(key) { this.attributes.delete(key) }, classList: { toggle() {}, contains() { return false } },
      })
      nodes.set(id, el)
    }
    return nodes.get(id)
  }
  // These tests exercise the activity after the player selects its object in the room.
  const click = id => {
    const wasOnMap = !node('field').hidden
    node(id).click()
    if (wasOnMap && !node('fork-choice').hidden) node('fork-continue').click()
    if (wasOnMap && !node('baker-answer').hidden) node('baker-answer').click()
    if (wasOnMap && !node('location-room').hidden && id !== 'arrive-home') node('room-object').click()
  }
  const oldDocument = globalThis.document
  globalThis.document = { getElementById: node }
  t.after(() => {
    if (oldDocument === undefined) delete globalThis.document
    else globalThis.document = oldDocument
  })
  return { node, click }
}

function setupKitchenScreen(t) {
  const { node, click } = setupScreen(t)
  const solves = []
  const closed = []
  const tables = []
  function open() {
    new GameShell(null, null, null, null,
      attemptId => new KitchenAttempt(attemptId),
      (parent, attempt, solved, changed) => {
        tables.push({
          attempt,
          changed,
          inspect(cell = cookieCell) { const result = attempt.inspect(cell); changed(); if (result) solved(result) },
          move(row, col, dr, dc) {
            const result = attempt.move({ row, col }, { row: row + dr, col: col + dc })
            changed()
            if (result) solved(result)
          },
        })
        solves.push((sceneId = 'kitchen', attemptId = attempt.attemptId) => solved({ sceneId, attemptId }))
        return { close() { closed.push(attempt.attemptId) }, returnToTable() { attempt.returnToTable(); changed() } }
      }, 'test')
  }
  return { node, click, solves, closed, tables, open }
}

/** @Description Игрок со сценкой и без неё получает один заказ, открытую кофейню и прежний баланс. */
test(async function cookieSceneIsOptionalAndLocal(t) {
  const posts = []
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    if (!options.body) return progress('field')
    posts.push(JSON.parse(options.body).type)
    return Response.json({ stage: 'field', cookies: 1, backpack: ['Записка Дуду'],
      kitchenNote: { order: 'Торт', latitudeWhole: '-0', longitudeWhole: '+23' } })
  })
  async function runRoute(subtest, visit) {
    const { node, click, tables, open } = setupKitchenScreen(subtest)
    open()
    await new Promise(resolve => setImmediate(resolve))
    assert.equal(node('kitchen-memory').hidden, true)
    click('enter-kitchen')
    const table = tables[0]
    table.move(...kitchenRoute[0])
    if (visit) {
      table.move(3, 1, 0, -1)
      table.inspect()
      assert.equal(node('cookie-scene').hidden, false)
      assert.equal(node('kitchen-puzzle').hidden, true)
      click('return-to-table')
      table.move(3, 0, 0, 1)
      assert.equal(node('cookie-scene').hidden, true)
      assert.equal(node('kitchen-puzzle').hidden, false)
    }
    assert.deepEqual(posts, [])
    for (const move of kitchenRoute.slice(1)) table.move(...move)
    table.inspect(noteCell)
    await new Promise(resolve => setImmediate(resolve))
    assert.deepEqual(posts.splice(0), ['completeScene'])
    assert.equal(node('order-form').hidden, false)
    assert.equal(node('replay-kitchen').hidden, true)
    click('leave-note')
    assert.equal(node('kitchen-memory').hidden, false)
    assert.equal(node('personal-cafe').hidden, false)
    assert.equal(node('balance').textContent, '1 печенька')
  }
  /** @Description После просмотра печенья решение стола выдаёт один заказ. */
  await t.test(async function kitchenRouteWithCookie(subtest) {
    await runRoute(subtest, true)
  })
  /** @Description При пропуске печенья решение стола выдаёт тот же заказ. */
  await t.test(async function kitchenRouteWithoutCookie(subtest) {
    await runRoute(subtest, false)
  })
})

/** @Description Карточка и бланк читают сохранённую улику, каждая переигровка создаёт новый стол без повторной выдачи. */
test(async function replayKitchenFromSavedMemory(t) {
  const calls = []
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    calls.push(options.method || 'GET')
    return Response.json({ stage: 'field', cookies: 1, backpack: ['Записка Дуду'],
      kitchenNote: { order: 'Торт для Дуду', latitudeWhole: '-0', longitudeWhole: '+23' } })
  })
  const { node, click, solves, closed, tables, open } = setupKitchenScreen(t)
  open()
  await new Promise(resolve => setImmediate(resolve))
  assert.equal(node('enter-kitchen').hidden, true)
  for (const id of ['read-order', 'kitchen-memory']) {
    click(id)
    assert.equal(node('order-text').textContent, 'Торт для Дуду')
    assert.equal(node('latitude').textContent, '-x,□□□□□')
    assert.equal(node('longitude').textContent, '+y3,□□□□□')
    assert.equal(node('replay-kitchen').hidden, id === 'read-order')
    assert.equal(node('memory-item').hidden, id === 'read-order')
    click('leave-note')
    assert.equal(document.activeElement, node(id))
    assert.equal(node('field').hidden, false)
    assert.equal(node('personal-cafe').hidden, false)
  }
  assert.equal(tables.length, 0)
  click('kitchen-memory')
  click('replay-kitchen')
  const initial = tables[0].attempt.table
  assert.equal(initial.length, 7)
  tables[0].move(...kitchenRoute[0])
  assert.notDeepEqual(tables[0].attempt.table, initial)
  click('leave-kitchen')
  assert.equal(node('field').hidden, false)
  assert.equal(document.activeElement, node('kitchen-memory'))
  click('kitchen-memory')
  tables[0].changed()
  solves[0]()
  assert.equal(document.activeElement, node('note-title'))
  assert.equal(node('memory-item').hidden, false)
  assert.equal(node('order-text').textContent, 'Торт для Дуду')
  click('replay-kitchen')
  solves[0]()
  assert.equal(tables.length, 2)
  assert.deepEqual(tables[1].attempt.table, initial)
  for (const move of kitchenRoute) {
    tables[1].move(...move)
  }
  tables[1].inspect(noteCell)
  assert.deepEqual(closed, [1, 2])
  assert.equal(node('field').hidden, false)
  assert.equal(node('personal-cafe').hidden, false)
  assert.equal(node('balance').textContent, '1 печенька')
  assert.deepEqual(calls, ['GET'])
  solves[1]()
  assert.deepEqual(closed, [1, 2])
  assert.equal(node('field').hidden, false)
  assert.deepEqual(calls, ['GET'])
})

/** @Description Выход за ход до решения отменяет попытку до очистки, а при конфликте открывается сохранённый этап. */
test(async function abandonedKitchenIgnoresCallbacksAndConflictRestoresIntro(t) {
  const calls = []
  let resolveConflict
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    calls.push(options.method || 'GET')
    if (options.body && JSON.parse(options.body).type === 'completeScene') {
      return new Promise(resolve => { resolveConflict = resolve })
    }
    return progress('field')
  })
  const { node, click, solves, closed, tables, open } = setupKitchenScreen(t)
  open()
  await new Promise(resolve => setImmediate(resolve))
  click('enter-kitchen')
  const initial = tables[0].attempt.table
  for (const move of kitchenRoute.slice(0, -1)) tables[0].move(...move)
  assert.notDeepEqual(tables[0].attempt.table, initial)
  const cancel = tables[0].attempt.cancel.bind(tables[0].attempt)
  tables[0].attempt.cancel = () => { cancel(); solves[0]() }
  click('leave-kitchen')
  assert.equal(document.activeElement, node('enter-kitchen'))
  solves[0]()
  assert.deepEqual(calls, ['GET'])
  click('enter-kitchen')
  assert.deepEqual(tables[1].attempt.table, initial)
  tables[0].attempt.readingCookie = true
  tables[0].changed()
  assert.equal(node('cookie-scene').hidden, true)
  assert.equal(document.activeElement, node('leave-kitchen'))
  solves[0]()
  solves[1]('park')
  solves[1]('kitchen', tables[0].attempt.attemptId)
  assert.deepEqual(calls, ['GET'])
  assert.equal(node('kitchen-note').hidden, true)
  solves[1]()
  solves[1]()
  assert.deepEqual(closed, [1, 2])
  assert.deepEqual(calls, ['GET', 'POST'])
  assert.equal(node('kitchen-note').hidden, false)
  resolveConflict(Response.json({ stage: 'intro', cookies: 1, backpack: [] }, { status: 409 }))
  await new Promise(resolve => setImmediate(resolve))
  assert.equal(node('kitchen-note').hidden, true)
  assert.equal(node('field').hidden, false)
  assert.equal(node('arrive-home').hidden, false)
  click('arrive-home')
  click('room-object')
  await new Promise(resolve => setTimeout(resolve, 1550))
  assert.equal(node('intro').hidden, false)
  assert.equal(node('follow').disabled, false)
  click('follow')
  await new Promise(resolve => setImmediate(resolve))
  assert.equal(node('location-room').hidden, false)
  click('room-object')
  assert.equal(solves.length, 3)
})

/** @Description Поздние события кофейни и парка сохраняют управление и фокус в выбранной сцене. */
test(function demoScenesIgnoreCallbacksAfterExitAndAfterResult(t) {
  const { node, click } = setupScreen(t)
  const cafes = [], parks = []
  new GameShell(identity => new CafeAttempt(identity), (parent, attempt, show) => {
    const update = message => show(attempt, message)
    const win = () => show(attempt, '', attempt.identity)
    cafes.push({ update, win })
    update('Игра началась')
    return { hint() { update('Подсказка') }, close() { update('Закрытие') } }
  }, id => new ParkAttempt(id), (parent, attempt, pause, display) => {
    const win = () => display({ sceneId: 'park', attemptId: attempt.attemptId, bonusPhoto: false })
    parks.push({ pause, display, win, attempt })
    return { close() { pause(true); win() } }
  })
  click('follow')
  click('enter')
  cafes[0].update('Каскад')
  click('leave')
  assert.equal(document.activeElement, node('enter'))
  click('enter-park')
  cafes[0].win()
  cafes[0].update('Поздний каскад')
  assert.equal(node('park').hidden, false)
  assert.equal(node('retry-park').hidden, false)
  assert.equal(node('message').textContent, 'Каскад')
  assert.equal(document.activeElement, node('leave-park'))
  click('leave-park')
  assert.equal(document.activeElement, node('enter-park'))
  click('enter')
  parks[0].pause(true)
  parks[0].win()
  parks[0].display()
  cafes[0].win()
  assert.equal(node('park-pause').hidden, true)
  assert.equal(node('park-status').textContent, '')
  assert.equal(node('hint').disabled, false)
  assert.equal(document.activeElement, node('leave'))
  click('hint')
  assert.equal(node('message').textContent, 'Подсказка')
  cafes[1].win()
  cafes[1].update('Запоздалое сообщение')
  assert.equal(node('message').textContent, 'Всё на местах! Из пяти клочков сложился фрагмент координат.')
  click('leave')
  click('enter-park')
  parks[1].attempt.collectPhoto()
  parks[1].display()
  assert.equal(node('park-status').textContent, 'Демоснимок найден.')
  parks[1].win()
  parks[1].pause(true)
  parks[1].display()
  assert.match(node('park-status').textContent, /последний обрывок/)
  assert.equal(node('park-pause').hidden, true)
  assert.equal(node('retry-park').hidden, true)
  assert.equal(document.activeElement, node('leave-park'))
})

/** @Description При обрыве записка остаётся открытой, а двойное нажатие «Повторить» отправляет прежнюю команду один раз и открывает сохранённый заказ. */
test(async function retryKitchenSaveKeepsNoteOpenAndReusesCommand(t) {
  const requests = []
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    if (!options.body) return progress('field')
    assert.equal(url, '/api/journeys/test/actions')
    assert.equal(options.method, 'POST')
    return new Promise((resolve, reject) => requests.push({ body: options.body, resolve, reject }))
  })
  const { node, click, solves, closed, open } = setupKitchenScreen(t)
  open()
  await new Promise(resolve => setImmediate(resolve))
  click('enter-kitchen')
  solves[0]()
  solves[0]()
  click('leave-kitchen')
  function checkPending(message, retryVisible) {
    assert.equal(node('kitchen-note').hidden, false)
    assert.equal(node('note-saving').textContent, message)
    assert.equal(node('note-retry').hidden, !retryVisible)
    for (const id of ['order-form', 'field', 'personal-cafe', 'personal-kitchen']) assert.equal(node(id).hidden, true)
  }
  checkPending('Сохраняем находку…', false)
  assert.deepEqual(closed, [1])
  assert.equal(requests.length, 1)
  requests[0].reject(new TypeError('offline'))
  await new Promise(resolve => setImmediate(resolve))
  checkPending('Не удалось сохранить находку.', true)
  assert.equal(document.activeElement, node('note-retry'))
  click('note-retry')
  click('note-retry')
  checkPending('Сохраняем находку…', false)
  assert.equal(requests.length, 2)
  assert.equal(requests[1].body, requests[0].body)
  requests[1].resolve(Response.json({ stage: 'field', cookies: 1, backpack: ['Записка Дуду'],
    kitchenNote: { order: 'Забрать торт', latitudeWhole: '-0', longitudeWhole: '+23' } }))
  await new Promise(resolve => setImmediate(resolve))
  assert.equal(node('kitchen-note').hidden, false)
  assert.equal(node('note-retry').hidden, true)
  assert.equal(node('order-form').hidden, false)
  assert.equal(node('order-text').textContent, 'Забрать торт')
  assert.equal(node('latitude').textContent, '-x,□□□□□')
  assert.equal(node('longitude').textContent, '+y3,□□□□□')
  click('leave-note')
  assert.equal(node('field').hidden, false)
  assert.equal(node('balance').textContent, '1 печенька')
  assert.equal(node('personal-cafe').hidden, false)
})

test('После сбоя кухня повторяет ту же команду и показывает заказ только с целыми частями', async () => {
  const saved = { stage: 'field', cookies: 1, backpack: ['Записка Дуду'],
    kitchenNote: { order: 'Торт', latitudeWhole: '-0', longitudeWhole: '+23' } }
  const bodies = []
  let view
  const session = new JourneySession('test', next => { view = next }, async (url, options) => {
    assert.equal(url, '/api/journeys/test/actions')
    bodies.push(JSON.parse(options.body))
    if (bodies.length === 1) return new Response(null, { status: 500 })
    if (bodies.length === 2) return Response.json({ ...saved, kitchenNote: { ...saved.kitchenNote, latitudeWhole: '-0.12345' } })
    return Response.json(saved)
  })
  const pending = session.completeKitchen(17)
  assert.deepEqual(view, { state: 'busy', operation: 'kitchen' })
  await pending
  assert.deepEqual(view, { state: 'error', operation: 'kitchen' })
  await session.run()
  assert.deepEqual(view, { state: 'error', operation: 'kitchen' })
  await session.run()
  assert.deepEqual(view, { state: 'ready', progress: saved })
  const { actionId, ...command } = bodies[0]
  assert.match(actionId, /^[\da-f-]{36}$/)
  assert.deepEqual(command, { type: 'completeScene', sceneId: 'kitchen', attemptId: '17' })
  assert.deepEqual(bodies, Array(3).fill(bodies[0]))
})

test('Зависшее подтверждение прерывается, повтор сохраняет идентификатор действия', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const bodies = []
  let view
  const journey = new JourneySession('test', next => { view = next }, async (url, options) => {
    bodies.push(JSON.parse(options.body))
    if (bodies.length > 1) return progress('field')
    return new Promise((resolve, reject) => {
      options.signal.addEventListener('abort', () => reject(options.signal.reason), { once: true })
    })
  })
  const stalled = journey.run('confirm')
  assert.deepEqual(view, { state: 'busy', operation: 'confirm' })
  t.mock.timers.tick(10000)
  await stalled
  assert.deepEqual(view, { state: 'error', operation: 'confirm' })
  await journey.run()
  assert.equal(view.progress.stage, 'field')
  assert.deepEqual(bodies[1], bodies[0])
})

test('Свежая ссылка открывает вступление, сохранённая сразу открывает поле', async () => {
  for (const stage of ['intro', 'field']) {
    const views = []
    const journey = new JourneySession('test', view => views.push(view), async url => {
      assert.equal(url, '/api/journeys/test')
      return progress(stage)
    })
    await journey.run()
    assert.deepEqual(views, [
      { state: 'busy', operation: 'load' },
      { state: 'ready', progress: { stage, cookies: 1, backpack: [] } }
    ])
  }
})

test('После ошибки чтения повтор загружает сохранённое поле', async () => {
  let view, count = 0
  const journey = new JourneySession('test', next => { view = next }, async () =>
    ++count === 1 ? new Response(null, { status: 500 }) : progress('field'))
  await journey.run()
  assert.deepEqual(view, { state: 'error', operation: 'load' })
  await journey.run()
  assert.equal(view.progress.stage, 'field')
})

test('Двойной тап отправляет одну команду, после потери ответа повтор использует прежний идентификатор', async () => {
  const bodies = []
  let view
  const journey = new JourneySession('test', next => { view = next }, async (url, options) => {
    assert.equal(url, '/api/journeys/test/actions')
    bodies.push(JSON.parse(options.body))
    if (bodies.length === 1) throw new Error('offline')
    return progress('field')
  })
  await Promise.all([journey.run('confirm'), journey.run('confirm')])
  assert.equal(bodies.length, 1)
  assert.deepEqual(view, { state: 'error', operation: 'confirm' })
  await journey.run()
  assert.deepEqual(bodies[0], bodies[1])
  assert.equal(view.progress.stage, 'field')
})
