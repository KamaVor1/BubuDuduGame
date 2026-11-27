import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { join, resolve, parse } from 'node:path'
import { build, preview } from 'vite'
import { giftBuildConfig } from '../vite.config.ts'
import { loadGiftKit } from './gift-kit.mjs'

export async function turnCrank(tab) {
  if (await tab.visible('#film-focus')) await tab.tap(await tab.point('#film-focus', .66))
  const from = await tab.point('#cinema-crank', .25), to = await tab.point('#cinema-crank', .75)
  await tab.input('down', from)
  if (tab.touch) await tab.input('move', await tab.point('#cinema-crank', .5, .25))
  await tab.input('move', to)
  if (tab.touch) {
    await tab.input('move', await tab.point('#cinema-crank', .5, .75))
    await tab.input('move', from)
  }
  await tab.input('up', tab.touch ? from : to)
}

/** @Description Кинотеатр списывает одну печеньку, показывает фильм комплекта и сохраняет билет после перезапуска. */
export async function verifyCinema({ origin, browser, openJourney, api, backend, wait, restart, temporary, unusedPort, seed }) {
  const kit = loadGiftKit().publicKit
  const other = loadGiftKit(kit.id === 'classic' ? 'alternate' : 'classic').publicKit
  assert.notEqual(kit.cinema.video, other.cinema.video)
  const outDir = join(temporary, 'second-edition')
  const root = resolve('client')
  await build({ ...giftBuildConfig(other.id), root, configFile: false, build: { outDir }, logLevel: 'warn' })
  const second = await preview({ root, configFile: false, build: { outDir }, preview: {
    host: '127.0.0.1', port: await unusedPort(), strictPort: true, proxy: { '/api/journeys': backend },
  } })
  const saved = []
  const record = { introAction: randomUUID(), cookies: 1, backpack: ['Билет в музыкальный киоск'],
    kitchenNote: { order: 'Торт', latitudeWhole: '1', longitudeWhole: '2' },
    cafeOrder: { photoPieces: 6, strawberry: true, latitudeDigits: '1', longitudeDigits: '2' },
    photoTicket: { latitudeDigits: '3', longitudeDigits: '4' } }
  const screen = '#cinema-screen video', bag = '#backpack-cards video'
  const videoState = (tab, selector, prop) => tab.evaluate('document.querySelector(' + JSON.stringify(selector) + ').' + prop)
  async function playing(tab, selector, initial = 0) {
    await wait(async () => (await videoState(tab, selector, 'currentTime')) > initial + .1, 'advancing ' + selector)
  }
  async function checkTicket(tab, source, focus, interruptPlayback = false) {
    await tab.click('#open-backpack')
    const ticket = '#backpack-cards button'
    assert.match(await tab.evaluate('document.querySelector("#backpack-cards button").textContent'), /кинобилету/)
    if (interruptPlayback) {
      await tab.send('Network.setCacheDisabled', { cacheDisabled: true })
      await tab.send('Network.setBlockedURLs', { urls: ['*.webm*'] })
      await tab.click(ticket)
      await wait(() => tab.evaluate('document.querySelector("#backpack-cards [role=status]").textContent.includes("снова открой")'), 'ticket playback retry')
      await tab.click(ticket)
      await tab.send('Network.setBlockedURLs', { urls: [] })
    }
    for (const close of [ticket, '#leave-backpack']) {
      await tab.click(ticket)
      await tab.shown(bag)
      const initial = await videoState(tab, bag, 'currentTime')
      assert.equal(await videoState(tab, bag, 'controls'), true)
      await playing(tab, bag, initial)
      assert.equal(await videoState(tab, bag, 'currentSrc'), source)
      await tab.click(close)
      assert.equal(await videoState(tab, bag, 'paused'), true)
    }
    assert.equal(await tab.evaluate('document.activeElement.id'), focus)
  }
  try {
    for (const unlocked of [false, true]) {
      const id = randomUUID()
      if (unlocked) seed(id, { ...record, cookies: 0 })
      else await api(id, true)
      const before = await api(id)
      const tab = await openJourney(browser, origin, id)
      await tab.click('#enter-cinema')
      await tab.shown('#cinema-reason')
      assert.match(await tab.evaluate('document.querySelector("#cinema-reason").textContent'), unlocked ? /печенька/ : /киоск/)
      assert.equal(await tab.visible('#field'), true)
      assert.equal(tab.posts.length, 0)
      assert.deepEqual(await api(id), before)
      await tab.close()
    }
    for (const [edition, url, touch] of [[kit, origin, false], [other, second.resolvedUrls.local[0], true]]) {
      const id = randomUUID()
      seed(id, record)
      const tab = await openJourney(browser, url, id, touch)
      await tab.visit('#enter-cinema')
      await tab.click('#buy-cinema')
      await tab.shown('#cinema-crank')
      await tab.click('#leave-cinema')
      assert.equal(await tab.evaluate('document.activeElement.id'), 'kiosk-cell')
      await tab.visit('#enter-cinema')
      await tab.shown('#cinema-crank')
      const paid = await api(id)
      assert.equal(paid.cookies, 0)
      assert.equal(paid.backpack.includes('Кинобилет'), false)
      if (touch) {
        await tab.input('down', await tab.point('#cinema-crank'))
        await tab.send('Input.dispatchTouchEvent', { type: 'touchCancel', touchPoints: [] })
      } else await tab.click('#cinema-crank')
      assert.equal(tab.posts.length, 1)
      await tab.send('Network.setBlockedURLs', { urls: ['*.webm*'] })
      await turnCrank(tab)
      await wait(() => tab.evaluate('document.querySelector("#cinema-message").textContent.includes("не запустился")'), 'playback error')
      assert.deepEqual(await api(id), paid)
      await tab.send('Network.setBlockedURLs', { urls: [] })
      await tab.send('Fetch.enable', { patterns: [{ urlPattern: '*/actions', requestStage: 'Response' }] })
      await turnCrank(tab)
      await playing(tab, screen)
      const claim = await wait(() => tab.paused.shift(), 'ticket response')
      assert.equal(claim.responseStatusCode, 200)
      await tab.send('Fetch.failRequest', { requestId: claim.requestId, errorReason: 'ConnectionReset' })
      await tab.send('Fetch.disable')
      await tab.click('#cinema-retry')
      try {
        await wait(() => tab.evaluate('document.querySelector("#cinema-message").textContent.includes("Кинобилет")'), 'ticket saved')
      } catch (error) {
        throw Error(JSON.stringify({ touch, message: await tab.evaluate('document.querySelector("#cinema-message").textContent'),
          posts: tab.posts, progress: await api(id) }), { cause: error })
      }
      assert.equal(tab.posts.at(-1), tab.posts.at(-2))
      const source = await videoState(tab, screen, 'currentSrc')
      assert.ok(source.includes(parse(edition.cinema.video).name))
      await tab.click('#leave-cinema')
      assert.equal(await videoState(tab, screen, 'paused'), true)
      await checkTicket(tab, source, 'kiosk-cell')
      await tab.close()
      saved.push({ id, url, source, touch })
    }
    await restart()
    for (const { id, url, source, touch } of saved) {
      const progress = await api(id)
      assert.equal(progress.cookies, 0)
      assert.equal(progress.backpack.filter(item => item === 'Кинобилет').length, 1)
      const tab = await openJourney(browser, url, id, touch)
      await checkTicket(tab, source, 'photo-cell', true)
      await tab.visit('#enter-cinema')
      await turnCrank(tab)
      await playing(tab, screen)
      assert.equal(tab.posts.length, 0)
      await tab.close()
    }
    assert.deepEqual(await api(randomUUID()), { stage: 'intro', cookies: 1, backpack: [] })
    console.log('PASS cinema on mouse and touch, both editions, failed playback, claim retry, ticket replay, focus, restart and isolated links')
  } finally {
    await second.close()
  }
}
