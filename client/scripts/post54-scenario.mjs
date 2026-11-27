import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { join, resolve } from 'node:path'
import { build, preview } from 'vite'
import { giftBuildConfig } from '../vite.config.ts'
import { loadGiftKit } from './gift-kit.mjs'

export async function scratchPost(tab, y) {
  const from = await tab.point('#post-coating', .03, y), to = await tab.point('#post-coating', .97, y)
  await tab.input('down', from)
  await tab.input('move', to)
  await tab.input('up', to)
}

export async function verifyPost({ origin, browser, openJourney, api, wait, restart, seedLegacy, temporary, unusedPort, backend }) {
  const { publicKit } = loadGiftKit()
  const other = loadGiftKit(publicKit.id === 'classic' ? 'alternate' : 'classic').publicKit
  const digits = { latitudeDigits: '1', longitudeDigits: '2' }
  const ready = {
    introAction: randomUUID(), cookies: 1,
    backpack: ['Записка Дуду', 'Коробка с частями снимка', 'Клубника', 'Билет в музыкальный киоск', 'Клавиша', 'Бант'],
    kitchenNote: { order: 'Торт', latitudeWhole: '-0', longitudeWhole: '+23' },
    cafeOrder: { ...digits, photoPieces: 6, strawberry: true }, photoTicket: digits, kioskKey: digits, parkBow: digits,
  }
  const item = 'Купон на свидание'
  for (const locked of [true, false]) {
    const id = randomUUID()
    if (locked) await api(id, true)
    else seedLegacy(id, { ...ready, cookies: 0 })
    const before = await api(id)
    const tab = await openJourney(browser, origin, id)
    await tab.click('#enter-post')
    await tab.shown('#post-reason')
    assert.equal(await tab.evaluate('document.querySelector("#post-reason").textContent'),
      locked ? 'Сначала открой мастерскую.' : 'Чтобы открыть почту, нужна одна печенька.')
    assert.equal(await tab.visible('#field'), true)
    assert.deepEqual(await api(id), before)
    await tab.close()
  }
  async function checkCard(tab, selector, kit) {
    await tab.shown(selector)
    const text = tag => tab.evaluate('document.querySelector(' + JSON.stringify(selector + ' ' + tag) + ').textContent')
    assert.equal(await text('h2'), kit.post.title)
    assert.equal(await text('p'), kit.post.invitation)
  }
  async function checkBag(tab, kit, returnCell) {
    await tab.click('#open-backpack')
    await tab.click('#backpack-cards button')
    await checkCard(tab, '#backpack-cards .post-coupon', kit)
    await tab.click('#leave-backpack')
    await tab.shown('#field')
    assert.equal(await tab.evaluate('document.activeElement.id'), returnCell)
  }
  async function disablePostCanvas(tab) {
    await tab.send('Page.enable')
    await tab.send('Page.addScriptToEvaluateOnNewDocument', { source: `
      const original = HTMLCanvasElement.prototype.getContext
      HTMLCanvasElement.prototype.getContext = function(type, ...options) {
        if (this.id === 'post-coating' && type === '2d') return null
        return original.call(this, type, ...options)
      }
    ` })
    await tab.send('Page.reload', { ignoreCache: true })
    await wait(() => tab.evaluate('performance.getEntriesByType("navigation")[0]?.type === "reload"'), 'reload')
    await tab.shown('#field')
    assert.equal(await tab.evaluate('document.querySelector("#post-coating").getContext("2d")'), null)
  }
  const root = resolve('client'), outDir = join(temporary, 'second-edition')
  await build({ ...giftBuildConfig(other.id), root, configFile: false, build: { outDir }, logLevel: 'warn' })
  const second = await preview({ root, configFile: false, build: { outDir }, preview: {
    host: '127.0.0.1', port: await unusedPort(), strictPort: true, proxy: { '/api/journeys': backend },
  } })
  try {
    const unavailableId = randomUUID()
    seedLegacy(unavailableId, ready)
    const unsupported = await openJourney(browser, second.resolvedUrls.local[0], unavailableId)
    const before = await api(unavailableId)
    await disablePostCanvas(unsupported)
    await unsupported.visit('#enter-post')
    await unsupported.shown('#post-message')
    assert.match(await unsupported.evaluate('document.querySelector("#post-message").textContent'), /другом браузере/)
    assert.equal(await unsupported.visible('#buy-post'), false)
    await unsupported.click('#leave-post')
    await unsupported.click('#open-backpack')
    await unsupported.shown('#backpack')
    assert.deepEqual(await api(unavailableId), before)
    await unsupported.close()
    const saved = []
    for (const [url, kit, touch] of [[second.resolvedUrls.local[0], other, false], [origin, publicKit, true]]) {
      const id = randomUUID()
      const finalized = { workshopEnvelope: digits, giftOpenedAction: randomUUID(), backpack: [...ready.backpack, 'Конверт'] }
      seedLegacy(id, { ...ready, ...(touch ? finalized : {}) })
      const tab = await openJourney(browser, url, id, touch)
      if (touch) await tab.click('#return-field')
      await tab.visit('#enter-post')
      await tab.click('#buy-post')
      await tab.shown('#post-coating')
      const paid = await api(id)
      assert.equal(paid.cookies, 0)
      assert.deepEqual(paid.openedHouses, ['post'])
      assert.ok(!paid.backpack.includes(item))
      await scratchPost(tab, .25)
      const pixel = x => tab.evaluate('document.querySelector("#post-coating").getContext("2d").getImageData(160,' + x + ',1,1).data[3]')
      assert.equal(await pixel(45), 0)
      assert.equal(await pixel(135), 255)
      for (let i = 0; i < 6; i++) await scratchPost(tab, .25)
      await tab.click('#leave-post')
      await tab.shown('#field')
      assert.equal(await tab.evaluate('document.activeElement.id'), 'workshop-cell')
      assert.equal(await tab.visible(touch ? '#read-workshop-card' : '#enter-workshop'), true)
      await tab.click('#open-backpack')
      await tab.shown('#backpack')
      assert.equal(await tab.visible('#backpack-cards button'), false)
      await tab.click('#leave-backpack')
      await tab.visit('#enter-post')
      assert.equal(await pixel(45), 0)
      assert.deepEqual(await api(id), paid)
      if (!touch) await tab.send('Fetch.enable', { patterns: [{ urlPattern: '*/actions', requestStage: 'Response' }] })
      for (const y of [.1, .26, .4, .54, .68, .76, .9]) await scratchPost(tab, y)
      if (!touch) {
        const lost = await wait(() => tab.paused.shift(), 'coupon response')
        await tab.send('Fetch.failRequest', { requestId: lost.requestId, errorReason: 'ConnectionReset' })
        await tab.send('Fetch.disable')
        await tab.click('#post-retry')
      }
      await wait(async () => !await tab.visible('#post-coating'), 'revealed coupon')
      await checkCard(tab, '#post-letter .post-coupon', kit)
      if (!touch) assert.equal(tab.posts.at(-1), tab.posts.at(-2))
      await tab.click('#leave-post')
      await checkBag(tab, kit, 'workshop-cell')
      const after = await api(id)
      assert.deepEqual(after, { ...paid, backpack: [...paid.backpack, item], souvenirs: { post: 'date' } })
      saved.push({ id, touch, after, url, kit })
      await tab.close()
    }
    await restart()
    for (const { id, touch, after, url, kit } of saved) {
      const tab = await openJourney(browser, url, id, touch)
      if (touch) await tab.click('#return-field')
      else await disablePostCanvas(tab)
      await tab.shown('#field')
      const startingCell = await tab.evaluate('document.querySelector("#field [aria-current=location]").id')
      await checkBag(tab, kit, startingCell)
      await tab.visit('#enter-post')
      await checkCard(tab, '#post-letter .post-coupon', kit)
      await tab.click('#leave-post')
      await tab.shown('#field')
      assert.equal(await tab.evaluate('document.activeElement.id'), 'workshop-cell')
      assert.deepEqual(await api(id), after)
      await tab.close()
    }
    console.log('PASS post', other.id, 'mouse,', publicKit.id, 'portrait touch after finale, unique coverage, retry, backpack and restart')
  } finally {
    await second.close()
  }
}
