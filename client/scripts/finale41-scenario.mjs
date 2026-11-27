import { findLabel } from '../src/adapter/houses.ts'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { readdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { assets, loadGiftKit } from './gift-kit.mjs'
import { renderTag } from './print-tag.mjs'

export async function earnEnvelope(id, api, backend, scenes = ['kitchen', 'cafe', 'photo', 'kiosk', 'park', 'workshop']) {
  await api(id, true)
  for (const sceneId of scenes) {
    const response = await fetch(backend + '/api/journeys/' + id + '/actions', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ type: 'completeScene', actionId: randomUUID(), sceneId, attemptId: '1',
        ...(sceneId === 'park' && { bonusPhoto: true }) })
    })
    assert.equal(response.status, 200)
  }
}

async function verifySelectedMedia(page, kit, wait) {
  async function matchesAsset(url, file) {
    const response = await fetch(url)
    assert.ok(response.ok)
    assert.deepEqual(Buffer.from(await response.arrayBuffer()), await readFile(new URL(file, assets)))
  }
  await page.visit('#read-photo-card')
  await page.click('#replay-photo')
  await page.shown('#photo-grid button')
  const photo = await page.evaluate("new URL(document.querySelector('#photo-grid button').style.backgroundImage.slice(5,-2), document.baseURI).href")
  await matchesAsset(photo, kit.photo.image)
  await page.click('#leave-photo')
  await page.click('#read-bonus-photo')
  await matchesAsset(await page.evaluate("document.querySelector('#bonus-photo-image').src"), kit.bonusPhoto.image)
  await page.click('#leave-bonus-photo')
  await page.visit('#read-kiosk-card')
  assert.equal(await page.evaluate("document.querySelector('#clue-text').textContent"), kit.clue.transcript)
  await matchesAsset(await page.evaluate("document.querySelector('#clue-audio').src"), kit.clue.recording)
  await page.click('#play-clue')
  await wait(() => page.evaluate("document.querySelector('#clue-audio').currentTime > 0"), 'selected recording')
  await page.click('#leave-key')
}

function imagePixels(image) {
  if (!image?.naturalWidth) return
  const canvas = document.createElement('canvas')
  canvas.width = image.naturalWidth
  canvas.height = image.naturalHeight
  canvas.getContext('2d').drawImage(image, 0, 0)
  return canvas.toDataURL()
}

async function collectScenePictures(page, wait) {
  // Observe the Phaser game as it binds its frame callback. Production keeps
  // these instances private, and the image loader uses temporary blob URLs.
  await page.evaluate(`window.originalBind = Function.prototype.bind
    Function.prototype.bind = function(owner, ...args) {
      if (owner?.step === this && owner.loop && owner.scene) window.sceneGame = owner
      return Reflect.apply(window.originalBind, this, [owner, ...args])
    }`)
  const pictures = {}
  try {
    for (const [item, entry, replay, leave] of [
      ['saucer', '#kitchen-memory', '#replay-kitchen', '#leave-kitchen'],
      ['strawberry', '#read-cafe-card', '#replay-cafe', '#leave'],
      ['bow', '#read-park-card', '#replay-park', '#leave-park'],
    ]) {
      await page.visit(entry)
      await page.click(replay)
      pictures[item] = await wait(() => page.evaluate(`(() => {
        const game = window.sceneGame
        if (!game?.canvas?.isConnected) return
        const sprite = game.scene.getScenes(true).flatMap(scene => scene.children.list)
          .find(child => child.texture?.key === ${JSON.stringify(item)})
        return (${imagePixels})(sprite?.texture.getSourceImage())
      })()`), 'rendered scene texture ' + item)
      await page.click(leave)
    }
    await page.visit('#read-kiosk-card')
    await page.shown('#kiosk-card img')
    pictures.key = await wait(() => page.evaluate(`(${imagePixels})(document.querySelector('#kiosk-card img'))`), 'kiosk key')
    await page.click('#leave-key')
    return pictures
  } finally {
    await page.evaluate('Function.prototype.bind = window.originalBind')
  }
}

async function solveOffline(page, edition, scenePictures, wait) {
  const kit = loadGiftKit(edition).publicKit
  const tag = await renderTag(kit, '0557')
  const digits = new Map()
  for (const [, src, digit] of tag.matchAll(/<img src="([^"]+)"[^>]*><figcaption>(\d)<\/figcaption>/g)) {
    digits.set(src, digit)
  }
  assert.equal(digits.size, 4)
  const cardImages = await page.evaluate("Array.from(document.querySelectorAll('#cards img'), img => img.naturalWidth > 0 && img.src)")
  assert.equal(cardImages.length, 4)
  assert.deepEqual(new Set(cardImages), new Set(digits.keys()))
  assert.notEqual(cardImages.map(img => digits.get(img)).join(''), '0557')
  assert.doesNotMatch(await page.evaluate("document.body.innerText"), /\d/)
  assert.equal(await page.visible('#hint-order'), false)
  for (const [item, scene] of Object.entries({ bow: 'парке', key: 'киоске', strawberry: 'кафе', saucer: 'кухне' })) {
    await page.click('#card-' + item)
    await page.shown('#memory')
    await wait(() => page.evaluate("document.querySelector('#memory img').naturalWidth > 0"), 'decoded memory')
    const picture = await readFile(new URL(kit.keepsakes[item], assets))
    assert.equal(await page.evaluate("document.querySelector('#memory img').src"), 'data:image/png;base64,' + picture.toString('base64'))
    const memoryPixels = await page.evaluate(`(${imagePixels})(document.querySelector('#memory img'))`)
    assert.equal(memoryPixels, scenePictures[item], edition + ' scene and offline memory: ' + item)
    assert.match(await page.evaluate("document.querySelector('#memory p').textContent"), new RegExp(scene), item)
    assert.doesNotMatch(await page.evaluate("document.body.innerText"), /\d/)
    await page.click('#memory .back')
    await page.shown('#riddle')
  }
  await page.click('#show-hint')
  await page.shown('#hint-order')
  const images = await page.evaluate("Array.from(document.querySelectorAll('#hint-order img'), img => img.naturalWidth > 0 && img.src)")
  assert.equal(images.map(img => digits.get(img)).join(''), '0557')
  assert.doesNotMatch(await page.evaluate("document.body.innerText"), /\d/)
  await page.click('#hint .back')
  await page.shown('#riddle')
}

export async function verifyFinale({ origin, browser, openJourney, api, backend, wait, disconnect, reconnect, restart, playRoute }) {
  const { publicKit, finale, privateDir } = loadGiftKit()
  const previewEdition = publicKit.id === 'classic' ? 'alternate' : 'classic'
  const id = randomUUID(), alternateId = randomUUID(), other = randomUUID()
  if (playRoute) await playRoute(id)
  else await earnEnvelope(id, api, backend)
  const before = await api(id)
  console.log('Finale envelope ready')
  let tab = await openJourney(browser, origin, id, true)
  await tab.shown('#kitchen-memory')
  const classicPictures = await collectScenePictures(tab, wait)
  await tab.visit('#read-workshop-card')
  await tab.send('Fetch.enable', { patterns: [{ urlPattern: '*/finale/*/hint' }] })
  await tab.click('#prepare-finale')
  const request = await wait(() => tab.paused.shift(), 'hint download')
  await tab.send('Fetch.failRequest', { requestId: request.requestId, errorReason: 'ConnectionReset' })
  await tab.send('Fetch.disable')
  const retry = () => tab.evaluate("document.querySelector('#prepare-finale')?.textContent === 'Повторить подготовку' && !document.querySelector('#prepare-finale').disabled")
  await wait(retry, 'retry after interrupted material')
  assert.equal(await tab.visible('#map'), false)
  await tab.evaluate("window.originalPut = Cache.prototype.put; Cache.prototype.put = async () => { throw new Error('quota') }")
  await tab.click('#prepare-finale')
  await wait(retry, 'retry after storage failure')
  console.log('PASS interrupted download and storage retry')
  await tab.evaluate('Cache.prototype.put = window.originalPut')
  const second = await openJourney(browser, origin, id)
  await second.visit('#read-workshop-card')
  console.log('Second envelope open')
  await Promise.all([tab, second].map(page => page.evaluate("document.getElementById('prepare-finale').click()")))
  await Promise.all([tab.shown('#map'), second.shown('#map')])
  console.log('PASS concurrent preparation')
  const bundle = await tab.evaluate("JSON.parse(document.getElementById('bundle').textContent)")
  await earnEnvelope(alternateId, api, backend)
  const alternateBefore = await api(alternateId)
  const alternate = await openJourney(browser, origin, alternateId)
  await verifySelectedMedia(alternate, publicKit, wait)
  await alternate.visit('#read-workshop-card')
  await alternate.click('#prepare-finale')
  await alternate.shown('#map')
  await alternate.click('#found')
  await alternate.shown('#riddle')
  await alternate.send('Page.navigate', { url: origin + '?journey=' + alternateId + '&art=' + previewEdition })
  await alternate.shown('#kitchen-memory')
  const alternatePictures = await collectScenePictures(alternate, wait)
  await alternate.visit('#read-workshop-card')
  await alternate.send('Fetch.enable', { patterns: [{ urlPattern: '*bow-' + previewEdition + '*.png' }] })
  await alternate.click('#prepare-finale')
  const failed = await wait(() => alternate.paused.shift(), 'alternate picture download')
  await alternate.send('Fetch.failRequest', { requestId: failed.requestId, errorReason: 'ConnectionReset' })
  await alternate.send('Fetch.disable')
  await wait(() => alternate.evaluate("document.querySelector('#prepare-finale')?.textContent === 'Повторить подготовку'"), 'picture retry')
  const savedUrl = origin + '?journey=' + alternateId + '&finale=1'
  await second.send('Page.navigate', { url: savedUrl })
  await second.shown('#riddle')
  assert.deepEqual(await second.evaluate("JSON.parse(document.getElementById('bundle').textContent).images"), bundle.images)
  await alternate.click('#prepare-finale')
  await alternate.shown('#riddle')
  const signed = value => /^[+-]/.test(value) ? value : '+' + value
  assert.equal(bundle.latitude, playRoute ? signed(finale.latitude) : '-0.68219')
  assert.equal(bundle.longitude, playRoute ? signed(finale.longitude) : '+123.80437')
  const link = new URL(await tab.evaluate("document.querySelector('#map').href"))
  assert.equal(link.hostname, 'yandex.ru')
  const point = [bundle.longitude, bundle.latitude].map(c => c.replace(/^\+/, '')).join(',')
  assert.equal(link.searchParams.get('ll'), point)
  assert.equal(link.searchParams.get('pt'), point + ',pm2rdm')
  assert.ok(!link.href.includes(id))
  assert.equal(await tab.evaluate('document.querySelector("#map").rel'), 'noreferrer')
  assert.equal(bundle.version, publicKit.version)
  const postcard = await readFile(new URL(finale.postcardImage, privateDir))
  assert.equal(bundle.postcardImage, 'data:image/png;base64,' + postcard.toString('base64'))
  const defaults = [finale.latitude, finale.longitude, postcard, bundle.postcardImage]
  for (const file of await readdir('client/dist', { recursive: true, withFileTypes: true })) {
    if (!file.isFile()) continue
    const asset = await readFile(join(file.parentPath, file.name))
    for (const value of [...defaults, bundle.latitude, bundle.longitude, ...Object.values(bundle.materials)])
      assert.ok(!asset.includes(value), 'Finale leaked in ' + file.name)
  }
  await tab.send('Page.bringToFront')
  await tab.click('#map')
  console.log('External map opened')
  const mapTab = await wait(async () => (await browser.send('Target.getTargets')).targetInfos.find(
    target => target.url === link.href), 'external map tab')
  await browser.send('Target.closeTarget', { targetId: mapTab.targetId })
  await disconnect()
  console.log('Frontend disconnected')
  await tab.click('#found')
  await tab.shown('#riddle')
  await tab.close()
  tab = await openJourney(browser, origin, id, true)
  await tab.shown('#riddle')
  assert.equal(await tab.evaluate("document.querySelector('#riddle').textContent"), bundle.materials.riddle)
  await solveOffline(tab, publicKit.id, classicPictures, wait)
  await alternate.shown('#riddle')
  await solveOffline(alternate, previewEdition, alternatePictures, wait)
  assert.deepEqual(await api(alternateId), alternateBefore)
  const key = JSON.stringify('bubu-finale-progress:' + id)
  const record = page => page.evaluate('JSON.parse(localStorage.getItem(' + key + '))')
  await tab.evaluate("window.originalSet = Storage.prototype.setItem; Storage.prototype.setItem = () => { throw Error('quota') }")
  await tab.click('#open-gift')
  await tab.shown('#save-error')
  assert.equal(await tab.visible('#postcard'), false)
  assert.deepEqual(await record(tab), { stage: 'at-box' })
  await tab.evaluate('Storage.prototype.setItem = window.originalSet')
  await tab.click('#retry-save')
  await tab.shown('#postcard')
  await wait(() => tab.evaluate("document.querySelector('#postcard img').naturalWidth > 0"), 'decoded offline postcard')
  assert.equal(await tab.evaluate("document.querySelector('#postcard img').src"), bundle.postcardImage)
  const pending = (await record(tab)).pending
  assert.match(pending, /^[\da-f-]{36}$/i)
  assert.equal(await tab.evaluate("document.querySelector('#return-field').disabled"), true)
  assert.equal(await tab.evaluate("document.querySelector('#postcard p').textContent"), bundle.materials.postcard)
  await tab.close()
  tab = await openJourney(browser, origin, id)
  await tab.shown('#postcard')
  assert.equal(await tab.evaluate("document.querySelector('#postcard p').textContent"), bundle.materials.postcard)
  await second.send('Page.navigate', { url: origin + '?journey=' + other })
  await wait(() => second.evaluate("document.body?.textContent.includes('ещё не сохранён')"), 'isolated offline journey')
  assert.equal(await second.visible('#postcard'), false)
  assert.deepEqual(await api(id), before)
  console.log('PASS offline close and return to riddle and postcard, storage retry and UUID isolation')

  await tab.send('Fetch.enable', { patterns: [{ urlPattern: '*/actions', requestStage: 'Response' }] })
  await reconnect()
  await tab.evaluate("dispatchEvent(new Event('online'))")
  const lost = await wait(() => tab.paused.shift(), 'gift response')
  assert.equal(lost.responseStatusCode, 200)
  assert.equal(JSON.parse(lost.request.postData).actionId, pending)
  assert.deepEqual(await api(id), { ...before, stage: 'postcard' })
  assert.equal((await record(tab)).pending, pending)
  await tab.send('Fetch.failRequest', { requestId: lost.requestId, errorReason: 'ConnectionReset' })
  await tab.send('Fetch.disable')
  await tab.evaluate("dispatchEvent(new Event('online'))")
  await wait(async () => !(await record(tab)).pending, 'gift acknowledged')
  assert.ok(tab.posts.filter(post => JSON.parse(post).actionId === pending).length >= 2)
  const count = tab.posts.length
  await restart()
  await tab.send('Page.navigate', { url: origin + '?journey=' + id })
  await tab.shown('#postcard')
  await tab.evaluate("dispatchEvent(new Event('online'))")
  assert.equal(tab.posts.length, count)
  assert.deepEqual(await api(id), { ...before, stage: 'postcard' })

  await tab.send('Fetch.enable', { patterns: [{ urlPattern: '*/api/journeys/' + id }] })
  await tab.send('Page.navigate', { url: origin + '?journey=' + id })
  const unavailable = await wait(() => tab.paused.shift(), 'unavailable progress API')
  await tab.send('Fetch.fulfillRequest', { requestId: unavailable.requestId, responseCode: 503 })
  await tab.shown('#postcard')
  await tab.send('Fetch.disable')
  assert.equal(await tab.evaluate("document.querySelector('#postcard p').textContent"), bundle.materials.postcard)

  const peer = await openJourney(browser, origin, alternateId)
  await peer.shown('#riddle')
  const tabs = [alternate, peer]
  for (const page of tabs) await page.send('Fetch.enable', { patterns: [{ urlPattern: '*/actions' }] })
  await alternate.click('#open-gift')
  const sender = await wait(() => tabs.find(page => page.paused.length), 'first tab sending gift')
  const command = JSON.parse(sender.paused.shift().request.postData)
  const survivor = tabs.find(page => page !== sender)
  await sender.close()
  const takeover = await wait(() => survivor.paused.shift(), 'remaining tab sending gift')
  assert.deepEqual(JSON.parse(takeover.request.postData), command)
  await survivor.send('Fetch.continueRequest', { requestId: takeover.requestId })
  await survivor.send('Fetch.disable')
  await survivor.shown('#postcard')
  await wait(() => survivor.evaluate("!JSON.parse(localStorage.getItem('bubu-finale-progress:" + alternateId + "')).pending"), 'remaining tab acknowledged')
  assert.deepEqual(await api(alternateId), { ...alternateBefore, stage: 'postcard' })
  console.log('PASS cached postcard during API outage and pending command takeover between tabs')

  const { browserContextId } = await browser.send('Target.createBrowserContext')
  const fresh = await openJourney(browser, origin, id, true, browserContextId)
  await fresh.shown('#postcard')
  assert.equal(await fresh.evaluate("document.querySelector('#postcard p').textContent"), bundle.materials.postcard)
  await fresh.click('#return-field')
  await fresh.shown('#field')
  assert.equal(await fresh.evaluate("document.querySelector('[aria-current=location]').id"), 'workshop-cell')
  const balance = await fresh.evaluate("document.querySelector('#balance').textContent")
  assert.ok(balance.startsWith(String(before.cookies) + ' '))
  await fresh.click('#open-backpack')
  const finds = await fresh.evaluate("document.querySelector('#backpack-finds').textContent")
  for (const item of before.backpack) assert.ok(finds.includes(findLabel(item)))
  await fresh.click('#leave-backpack')
  await fresh.visit('#read-park-card')
  await fresh.shown('#park-card')
  await fresh.click('#replay-park')
  await fresh.shown('#park')
  assert.deepEqual(await api(id), { ...before, stage: 'postcard' })
  console.log('PASS return to field with saved position, inventory, card and separate replay')
  await second.send('Page.navigate', { url: origin + '?journey=' + other })
  await second.shown('#arrive-home')
  assert.deepEqual(await api(other), { stage: 'intro', cookies: 1, backpack: [] })
  console.log('PASS stable gift command after lost response, confirmed postcard after restart, fresh device and clean link')
}
