import { findLabel } from '../src/adapter/houses.ts'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { build, preview } from 'vite'
import { giftBuildConfig } from '../vite.config.ts'
import { assets, loadGiftKit } from './gift-kit.mjs'
import { aimCapsule } from './capsule51-scenario.mjs'
import { turnCrank } from './cinema53-scenario.mjs'
import { scratchPost } from './post54-scenario.mjs'

const text = (tab, selector) => tab.evaluate('document.querySelector(' + JSON.stringify(selector) + ').textContent')
const focus = tab => tab.evaluate('document.activeElement.id')
const progressCell = tab => tab.evaluate("document.querySelector('#field [aria-current=location]').id")
const itemNames = ['Фотокапсула', 'Кинобилет', 'Купон на свидание']

async function loadedBytes(source) {
  const response = await fetch(source)
  assert.ok(response.ok, source)
  return Buffer.from(await response.arrayBuffer())
}

const assetBytes = file => readFile(new URL(file, assets))

async function matchesAsset(source, file) {
  assert.deepEqual(await loadedBytes(source), await assetBytes(file), file)
}

function capsulePhotos(kit) {
  return Promise.all(Object.entries(kit.capsules).map(async ([key, photo]) => ({
    key, caption: photo.caption, bytes: await assetBytes(photo.image),
  })))
}

async function checkSlots(tab, photos, wait) {
  await tab.shown('#drop-capsule')
  const slots = await wait(() => tab.evaluate(`(() => {
    const slots = [...document.querySelectorAll('#capsule-slots img')]
    if (slots.length === 3 && slots.every(img => img.naturalWidth && img.getClientRects().length))
      return slots.map(img => ({ caption: img.alt, source: img.currentSrc }))
  })()`), 'three capsule photos')
  const keys = []
  for (const slot of slots) {
    const bytes = await loadedBytes(slot.source)
    const photo = photos.find(candidate => candidate.bytes.equals(bytes))
    assert.ok(photo, 'unknown capsule photo: ' + slot.source)
    assert.equal(slot.caption, photo.caption, photo.key)
    keys.push(photo.key)
  }
  assert.deepEqual(keys.slice().sort(), ['heart', 'hug', 'ride'])
  return keys
}

async function checkClues(tab, saved, kit, wait) {
  for (const [entry, card, exit] of [
    ['read-order', 'order-form', 'leave-note'], ['read-cafe-card', 'cafe-card', 'leave-card'],
    ['read-photo-card', 'ticket-back', 'leave-ticket'], ['read-kiosk-card', 'kiosk-card', 'leave-key'],
    ['read-park-card', 'park-card', 'leave-bow'], ['read-workshop-card', 'envelope-card', 'leave-envelope'],
  ]) {
    if (entry === 'read-order') await tab.click('#' + entry)
    else await tab.visit('#' + entry)
    await tab.shown('#' + card)
    if (card === 'kiosk-card') {
      assert.equal(await text(tab, '#clue-text'), kit.clue.transcript)
      await tab.click('#play-clue')
      await wait(() => tab.evaluate("document.querySelector('#clue-audio').currentTime > 0"), 'recorded clue')
    }
    if (card === 'order-form') assert.equal(await text(tab, '#order-text'), saved.kitchenNote.order)
    if (card === 'envelope-card') {
      await checkCoordinates(tab, saved)
      await tab.shown('#saved-finale')
    }
    await tab.click('#' + exit)
    await tab.shown('#field')
  }
  const bonus = saved.backpack.includes('Бонусный снимок')
  assert.equal(await tab.visible('#read-bonus-photo'), bonus)
  if (bonus) {
    await tab.click('#read-bonus-photo')
    await tab.shown('#bonus-photo-image')
    await wait(() => tab.evaluate("document.querySelector('#bonus-photo-image').naturalHeight > 0"), 'bonus photo layout')
    await matchesAsset(await tab.evaluate("document.querySelector('#bonus-photo-image').src"), kit.bonusPhoto.image)
    await tab.click('#leave-bonus-photo')
    await tab.shown('#field')
  }
}

async function checkCoordinates(tab, progress) {
  const parts = [progress.cafeOrder, progress.photoTicket, progress.kioskKey, progress.parkBow, progress.workshopEnvelope]
  for (const axis of ['latitude', 'longitude']) {
    const value = await text(tab, '#envelope-' + axis)
    assert.match(value, /^[+-]?\d+,\d{5,6}$/)
    assert.equal(value, progress.kitchenNote[axis + 'Whole'] + ',' + parts.map(p => p[axis + 'Digits']).join(''))
  }
}

async function checkBag(tab, kit, saved, wait) {
  await tab.click('#open-backpack')
  assert.equal(await tab.evaluate("document.querySelectorAll('#pocket-cookies .biscuit').length"), 1)
  assert.equal(await text(tab, '#cookie-count'), '× ' + saved.cookies)
  assert.equal(await text(tab, '#backpack-finds'), saved.backpack.filter(name => !itemNames.includes(name)).map(findLabel).join(', '))
  const buttons = await tab.evaluate("Array.from(document.querySelectorAll('#backpack-cards button'), b => b.textContent)")
  const labels = ['Открыть фотокапсулу', 'Посмотреть фильм по кинобилету', 'Прочитать купон на свидание']
  assert.deepEqual(buttons.slice().sort(), labels.slice().sort())
  for (const label of labels) {
    const button = '#backpack-cards button:nth-of-type(' + (buttons.indexOf(label) + 1) + ')'
    await tab.click(button)
    if (label === labels[0]) {
      await tab.shown('#backpack-cards img')
      const source = await wait(() => tab.evaluate("document.querySelector('#backpack-cards img').naturalWidth && document.querySelector('#backpack-cards img').currentSrc"), 'selected photo')
      const photo = kit.capsules[saved.souvenirs.capsules]
      await matchesAsset(source, photo.image)
      assert.equal(await text(tab, '#backpack-cards .capsule-print figcaption'), photo.caption)
    } else if (label === labels[1]) {
      const player = '#backpack-cards video'
      await tab.shown(player)
      const time = () => tab.evaluate("document.querySelector('#backpack-cards video').currentTime")
      const initial = await time()
      await wait(async () => (await time()) > initial + .1, 'ticket playback')
      await matchesAsset(await tab.evaluate("document.querySelector('#backpack-cards video').currentSrc"), kit.cinema.video)
    } else {
      await tab.shown('#backpack-cards .post-coupon')
      assert.equal(await text(tab, '#backpack-cards .post-coupon h2'), kit.post.title)
      assert.equal(await text(tab, '#backpack-cards .post-coupon p'), kit.post.invitation)
    }
    await tab.click(button)
  }
  await tab.click('#leave-backpack')
  assert.equal(await focus(tab), 'kitchen-cell')
}

async function revisitHouses(tab, kit, saved, wait) {
  await tab.visit('#enter-capsules')
  await tab.shown('#capsule-result img')
  const photo = kit.capsules[saved.souvenirs.capsules]
  await matchesAsset(await tab.evaluate("document.querySelector('#capsule-result img').src"), photo.image)
  assert.equal(await text(tab, '#capsule-result figcaption'), photo.caption)
  assert.equal(await tab.visible('#buy-capsules'), false)
  assert.equal(await tab.visible('#drop-capsule'), false)
  await tab.click('#leave-capsules')
  assert.equal(await focus(tab), 'photo-cell')

  await tab.visit('#enter-cinema')
  await tab.shown('#cinema-crank')
  assert.match(await text(tab, '#cinema-message'), /Кинобилет в рюкзаке/)
  assert.equal(await tab.visible('#buy-cinema'), false)
  await turnCrank(tab)
  await wait(() => tab.evaluate("document.querySelector('#cinema-screen video').currentTime > 0"), 'repeat screening')
  await tab.click('#leave-cinema')
  assert.equal(await focus(tab), 'kiosk-cell')

  await tab.visit('#enter-post')
  await tab.shown('#post-letter .post-coupon')
  assert.equal(await text(tab, '#post-letter h2'), kit.post.title)
  assert.equal(await text(tab, '#post-letter p'), kit.post.invitation)
  assert.equal(await tab.visible('#buy-post'), false)
  assert.equal(await tab.visible('#post-coating'), false)
  await tab.click('#leave-post')
  assert.equal(await focus(tab), 'workshop-cell')
}

async function revisitKitchen(tab, kit, saved, wait) {
  assert.equal(await progressCell(tab), 'workshop-cell')
  await tab.visit('#kitchen-memory')
  await tab.shown('#order-form')
  assert.equal(await text(tab, '#order-text'), saved.kitchenNote.order)
  assert.equal(await tab.visible('#kitchen-table'), false)
  await tab.click('#leave-note')
  assert.equal(await focus(tab), 'kitchen-memory')
  await checkBag(tab, kit, saved, wait)
  assert.equal(await progressCell(tab), 'workshop-cell')

  await tab.visit('#kitchen-memory')
  await tab.click('#replay-kitchen')
  await tab.shown('#kitchen-table canvas')
  await tab.click('#leave-kitchen')
  assert.equal(await focus(tab), 'kitchen-memory')
  await checkBag(tab, kit, saved, wait)
  assert.equal(await progressCell(tab), 'workshop-cell')
}

/** @Description Игрок проходит две независимые ссылки, повторяет покупку после обрыва и сохраняет коллекцию после перезапуска. */
export async function verifyCollection({ origin, backend, browser, openJourney, api, wait, restart, temporary, unusedPort, playRoute, decorate }) {
  const id = randomUUID()
  const control = randomUUID(), gift = randomUUID()
  const fresh = { stage: 'intro', cookies: 1, backpack: [] }
  const kit = loadGiftKit().publicKit
  const other = loadGiftKit(kit.id === 'classic' ? 'alternate' : 'classic').publicKit
  const [photos, otherPhotos] = await Promise.all([capsulePhotos(kit), capsulePhotos(other)])
  for (const photo of photos) {
    assert.ok(otherPhotos.every(candidate => !candidate.bytes.equals(photo.bytes)), 'shared capsule photo: ' + photo.key)
  }
  assert.ok(!(await assetBytes(kit.cinema.video)).equals(await assetBytes(other.cinema.video)), 'identical films')
  assert.notEqual(kit.post.title, other.post.title)
  assert.notEqual(kit.post.invitation, other.post.invitation)
  const root = resolve('client'), outDir = join(temporary, 'second-edition')
  await build({ ...giftBuildConfig(other.id), root, configFile: false, build: { outDir }, logLevel: 'warn' })
  const second = await preview({ root, configFile: false, build: { outDir }, preview: {
    host: '127.0.0.1', port: await unusedPort(), strictPort: true, proxy: { '/api/journeys': backend },
  } })
  const secondOrigin = second.resolvedUrls.local[0]
  async function returnFromPostcard(tab) {
    await tab.shown('#postcard')
    await wait(() => tab.evaluate("!document.querySelector('#return-field').disabled"), 'confirmed postcard')
    await tab.click('#return-field')
    await tab.shown('#field')
  }
  async function collectAfterPostcard(url, controlId, readProgress) {
    const tab = await openJourney(browser, url, controlId)
    try {
      await tab.shown('#arrive-home')
      assert.deepEqual(await readProgress(controlId), fresh)
      await playRoute(tab)
      const story = await readProgress(controlId)
      await checkCoordinates(tab, story)
      assert.deepEqual(story.openedHouses ?? [], [])
      assert.deepEqual(story.souvenirs ?? {}, {})
      assert.equal(story.cookies, 2)
      await tab.click('#prepare-finale')
      await tab.click('#found')
      await tab.click('#open-gift')
      await returnFromPostcard(tab)
      assert.deepEqual(await readProgress(controlId), { ...story, stage: 'postcard' })
      await tab.visit('#enter-cinema')
      await tab.click('#buy-cinema')
      await tab.shown('#cinema-crank')
      await turnCrank(tab)
      await wait(async () => (await text(tab, '#cinema-message')).includes('Кинобилет'), 'control ticket')
      await tab.click('#leave-cinema')
      await tab.click('#open-backpack')
      await tab.click('#backpack-cards button')
      await tab.shown('#backpack-cards video')
      const collected = await readProgress(controlId)
      assert.deepEqual(collected, { ...story, stage: 'postcard', cookies: 1, openedHouses: ['cinema'],
        souvenirs: { cinema: 'ticket' }, backpack: [...story.backpack, 'Кинобилет'] })
      return collected
    } finally {
      await tab.close()
    }
  }
  async function collectAll(url, id, api, otherClient) {
    async function balance(tab, count) {
      await tab.shown('#balance')
      assert.match(await text(tab, '#balance'), new RegExp('^' + count + ' '))
      assert.equal(await tab.evaluate("document.querySelectorAll('#map-cookies .biscuit').length"), 1)
      assert.equal((await api(id)).cookies, count)
    }
    const tab = await openJourney(browser, url, id)
    assert.deepEqual(await api(id), fresh)
    await playRoute(tab)
    const story = await api(id)
    await checkCoordinates(tab, story)
    assert.equal(story.cookies, 2)
    assert.ok(story.backpack.includes('Бонусный снимок'), 'upper path photo')
    assert.equal(story.bakingReward, undefined)
    assert.deepEqual(story.openedHouses ?? [], [])
    assert.deepEqual(story.souvenirs ?? {}, {})
    await tab.click('#prepare-finale')
    await tab.click('#found')
    await tab.click('#open-gift')
    await returnFromPostcard(tab)
    assert.deepEqual(await api(id), { ...story, stage: 'postcard' })
    await balance(tab, 2)
    await tab.click('#open-backpack')
    await tab.shown('#backpack-empty')
    await tab.click('#leave-backpack')
    await tab.visit('#enter-capsules')
    assert.equal(await text(tab, '#buy-capsules'), 'Открыть за 1 печеньку')
    const purchaseStart = tab.posts.length
    await tab.send('Fetch.enable', { patterns: [{ urlPattern: '*/actions', requestStage: 'Response' }] })
    await tab.click('#buy-capsules')
    const lost = await wait(() => tab.paused.shift(), 'paid entrance response')
    assert.equal(lost.responseStatusCode, 200)
    const purchase = JSON.parse(lost.request.postData)
    assert.equal(purchase.type, 'openHouse')
    assert.equal(purchase.houseId, 'capsules')
    assert.ok(purchase.actionId)
    await tab.send('Fetch.failRequest', { requestId: lost.requestId, errorReason: 'ConnectionReset' })
    await tab.send('Fetch.disable')
    await tab.shown('#capsule-retry')
    const paid = await api(id)
    assert.equal(paid.cookies, 1)
    assert.deepEqual(paid.openedHouses, ['capsules'])
    assert.deepEqual(paid.souvenirs ?? {}, {})
    await tab.click('#capsule-retry')
    await tab.shown('#drop-capsule')
    await tab.click('#leave-capsules')
    assert.equal(await focus(tab), 'photo-cell')
    await tab.visit('#enter-capsules')
    const slotKeys = await checkSlots(tab, photos, wait)
    assert.deepEqual(tab.posts.slice(purchaseStart).map(body => JSON.parse(body)), [purchase, purchase])
    assert.deepEqual(await api(id), paid)
    // Revisit the paid machine in the other client while all three choices are still visible.
    const fieldHash = await tab.evaluate('location.hash')
    assert.equal(fieldHash, '#field')
    if (otherClient) {
      const previewTab = await openJourney(browser, otherClient, id, false, undefined, fieldHash)
      await previewTab.visit('#enter-capsules')
      await checkSlots(previewTab, otherPhotos, wait)
      assert.equal(previewTab.posts.length, 0)
      await previewTab.close()
      await tab.send('Page.bringToFront')
    }
    const choice = 'ride'
    await aimCapsule(tab, slotKeys.indexOf(choice))
    await tab.click('#drop-capsule')
    await tab.shown('#capsule-result img')
    await tab.click('#leave-capsules')
    assert.equal(await focus(tab), 'photo-cell')
    await balance(tab, 1)
    assert.deepEqual((await api(id)).souvenirs, { capsules: choice })
    await tab.visit('#enter-cinema')
    assert.equal(await text(tab, '#buy-cinema'), 'Войти за 1 печеньку')
    await tab.click('#buy-cinema')
    await tab.shown('#cinema-crank')
    await turnCrank(tab)
    await wait(async () => (await text(tab, '#cinema-message')).includes('Кинобилет'), 'ticket saved')
    await tab.click('#leave-cinema')
    assert.equal(await focus(tab), 'kiosk-cell')
    await balance(tab, 0)
    const beforePost = await api(id)
    assert.deepEqual(beforePost.souvenirs, { capsules: choice, cinema: 'ticket' })
    await tab.click('#enter-post')
    await tab.shown('#post-reason')
    assert.match(await text(tab, '#enter-post'), /1 🍪/)
    assert.match(await text(tab, '#post-reason'), /нужна одна печенька/)
    assert.equal(await tab.visible('#buy-post'), false)
    await checkClues(tab, beforePost, kit, wait)
    await tab.visit('#kitchen-memory')
    await tab.click('#replay-kitchen')
    await tab.shown('#kitchen-table canvas')
    await tab.click('#kitchen-help')
    assert.equal(await text(tab, '#kitchen-hint'), 'Сдвинь выделенный предмет на клетку влево.')
    await tab.click('#leave-kitchen')
    await balance(tab, 0)
    assert.deepEqual(await api(id), beforePost)
    await decorate(tab)
    await wait(async () => (await text(tab, '#baking-status')).includes('× 1'), 'baked cookie')
    await tab.click('#leave-baking')
    await balance(tab, 1)
    await tab.visit('#enter-post')
    assert.equal(await text(tab, '#buy-post'), 'Открыть за 1 печеньку')
    await tab.click('#buy-post')
    await tab.shown('#post-coating')
    for (const y of [.12, .27, .42, .54, .68, .76, .9]) await scratchPost(tab, y)
    await wait(async () => !await tab.visible('#post-coating'), 'revealed coupon')
    await tab.click('#leave-post')
    assert.equal(await focus(tab), 'workshop-cell')
    await balance(tab, 0)
    const saved = await api(id)
    assert.deepEqual(saved, { ...story, stage: 'postcard', cookies: 0, bakingReward: true,
      backpack: [...story.backpack, ...itemNames], openedHouses: ['capsules', 'cinema', 'post'],
      souvenirs: { capsules: choice, cinema: 'ticket', post: 'date' } })
    await tab.close()
    return saved
  }
  try {
    assert.deepEqual(await api(gift), fresh)
    const saved = await collectAll(origin, id, api, secondOrigin)
    const controlSaved = await collectAfterPostcard(origin, control, api)
    for (const [url, edition] of [[origin, kit], [secondOrigin, other]]) {
      await restart(edition === other ? other.id : undefined)
      const restored = await openJourney(browser, url, id)
      await returnFromPostcard(restored)
      assert.match(await text(restored, '#balance'), /^0 /)
      await revisitHouses(restored, edition, saved, wait)
      await revisitKitchen(restored, edition, saved, wait)
      await checkClues(restored, saved, edition, wait)
      assert.equal(restored.posts.length, 0)
      assert.deepEqual(await api(id), saved)
      assert.deepEqual(await api(control), controlSaved)
      assert.deepEqual(await api(gift), fresh)
      await restored.close()
      console.log('PASS restored postcard, collection, clues and balance:', edition.id)
    }
    console.log('PASS two independent routes, lost purchase response and untouched gift after restart')
    const deployed = process.env.JOURNEY_REHEARSAL_ORIGIN
    if (deployed) {
      const url = new URL('/', deployed).href
      async function liveProgress(journeyId) {
        const response = await fetch(new URL('/api/journeys/' + journeyId, url))
        assert.equal(response.status, 200)
        return response.json()
      }
      const rehearsalId = randomUUID(), controlId = randomUUID()
      const giftId = process.env.JOURNEY_REHEARSAL_GIFT_ID
      assert.match(giftId ?? '', /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i,
        'Set JOURNEY_REHEARSAL_GIFT_ID to the issued gift UUID for the deployed rehearsal')
      assert.deepEqual(await liveProgress(giftId), fresh)
      const rehearsal = await collectAll(url, rehearsalId, liveProgress)
      await collectAfterPostcard(url, controlId, liveProgress)
      assert.deepEqual(await liveProgress(rehearsalId), rehearsal)
      assert.deepEqual(await liveProgress(giftId), fresh)
      console.log('PASS desktop mouse on deployed rehearsal:', url)
    }
  } finally {
    await second.close()
  }
}
