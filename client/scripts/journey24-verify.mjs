// Run from the project root after make build and the client production build.
// With multiple distributions, pass the desired .tar filename as the sole argument.
import { kitchenRoute } from './kitchen-route.mjs'
import assert from 'node:assert/strict'
import { execFileSync, spawn } from 'node:child_process'
import { once } from 'node:events'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { delimiter, join, resolve } from 'node:path'
import { randomUUID } from 'node:crypto'
import { setTimeout as sleep } from 'node:timers/promises'
import { preview } from 'vite'
import { earnEnvelope, verifyFinale } from './finale41-scenario.mjs'
import { verifyCapsules } from './capsule51-scenario.mjs'
import { verifyCinema } from './cinema53-scenario.mjs'
import { verifyCollection } from './collection55-scenario.mjs'
import { verifyPost } from './post54-scenario.mjs'
import { playGiftRoute, playPark } from './gift-route.mjs'

const distributions = 'build/distributions'
const archives = existsSync(distributions) ? readdirSync(distributions, { withFileTypes: true })
  .filter(entry => entry.isFile() && entry.name.endsWith('.tar')).map(entry => entry.name) : []
const rehearse = process.argv.includes('--rehearsal')
const finaleOnly = rehearse || process.argv.includes('--finale')
const capsules = process.argv.includes('--capsules')
const lan = process.argv.includes('--lan')
const collection = process.argv.includes('--collection')
const baking = process.argv.includes('--baking')
const post = process.argv.includes('--post')
const cinema = process.argv.includes('--cinema')
const [requested, ...extra] = process.argv.slice(2).filter(arg => !['--lan', '--finale', '--rehearsal', '--capsules', '--post', '--cinema', '--baking', '--collection'].includes(arg))
if (extra.length) throw Error('Pass one distribution .tar filename')
if (!archives.length) throw Error('No .tar in build/distributions. Run make build first.')
if (requested !== undefined && !archives.includes(requested)) throw Error('Distribution archive not found: ' + requested)
if (requested === undefined && archives.length > 1) throw Error('Pass one distribution filename: ' + archives.join(', '))
const archive = requested ?? archives[0]
async function unusedPort() {
  const socket = createServer()
  socket.listen(0, '127.0.0.1')
  await once(socket, 'listening')
  const port = socket.address().port
  await new Promise(resolve => socket.close(resolve))
  return port
}
const [publicPort, privatePort] = await Promise.all([unusedPort(), unusedPort()])
const backend = 'http://127.0.0.1:' + publicPort
const temporary = mkdtempSync(join(tmpdir(), 'journey24-'))
const data = join(temporary, 'data')
const libraries = join(temporary, archive.slice(0, -4), 'lib', '*')
const children = new Set()
let frontend

async function launch(executable, args, options) {
  const child = spawn(executable, args, { windowsHide: true, ...options })
  await once(child, 'spawn')
  children.add(child)
  child.once('exit', () => children.delete(child))
  return child
}

async function wait(check, label) {
  for (let i = 0; i < 200; i++) {
    const result = await check()
    if (result) return result
    await sleep(100)
  }
  throw Error('Timeout waiting for ' + label)
}

async function boot(restart = false, edition) {
  const config = join(temporary, 'local.conf')
  writeFileSync(config, 'include classpath("application.conf")\nhttpServer.publicApiHttpPort=' + publicPort +
    '\nhttpServer.privateApiHttpPort=' + privatePort + '\n')
  let classpath = libraries
  if (edition) {
    const resources = join(temporary, 'edition-resources')
    mkdirSync(join(resources, 'gift-kits'), { recursive: true })
    writeFileSync(join(resources, 'gift-kits', 'selected.txt'), edition)
    classpath = resources + delimiter + libraries
  }
  const server = await launch('java', ['-Dconfig.file=' + config, '-cp', classpath, 'dev.bubududugame.MainKt'], {
    cwd: temporary, stdio: 'ignore',
    env: { ...process.env, JOURNEY_DATA_DIR: data,
      JOURNEY_LATITUDE: restart ? '31.11111' : rehearse ? undefined : '-0.68219',
      JOURNEY_LONGITUDE: restart ? '-72.22222' : rehearse ? undefined : '+123.80437' },
  })
  await wait(async () => {
    if (server.exitCode !== null) throw Error('Kora exited with ' + server.exitCode)
    try { return (await fetch(backend + '/test')).ok } catch { return false }
  }, 'Kora')
  return server
}

async function api(id, confirm = false) {
  const url = backend + '/api/journeys/' + id
  const response = confirm ? await fetch(url + '/actions', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ type: 'confirmIntro', actionId: randomUUID() }),
  }) : await fetch(url)
  assert.equal(response.status, 200)
  return response.json()
}

async function connectChrome() {
  const chrome = await launch(process.env.CHROME_BIN || 'C:/Program Files/Google/Chrome/Application/chrome.exe',
    ['--headless=new', ...(lan ? ['--no-proxy-server', '--host-resolver-rules=MAP park.test 127.0.0.1'] : []), '--remote-debugging-pipe', '--no-first-run', '--disable-background-timer-throttling',
      '--disable-renderer-backgrounding', '--user-data-dir=' + join(temporary, 'chrome'), 'about:blank'],
    { stdio: ['ignore', 'ignore', 'ignore', 'pipe', 'pipe'] })
  const pending = new Map()
  const observers = new Map()
  let buffer = '', sequence = 0
  chrome.stdio[4].setEncoding('utf8').on('data', data => {
    buffer += data
    let end
    while ((end = buffer.indexOf('\0')) >= 0) {
      const message = JSON.parse(buffer.slice(0, end))
      buffer = buffer.slice(end + 1)
      if (message.id) {
        const request = pending.get(message.id)
        if (!request) continue
        pending.delete(message.id)
        if (message.error) request.reject(Error(message.error.message))
        else request.resolve(message.result)
      } else observers.get(message.sessionId)?.(message)
    }
  })
  chrome.once('exit', () => {
    for (const request of pending.values()) request.reject(Error('Chrome exited'))
  })
  function send(method, params = {}, sessionId) {
    return new Promise((resolve, reject) => {
      const id = ++sequence
      const timer = setTimeout(() => { pending.delete(id); reject(Error('Chrome timed out: ' + method)) }, 30000)
      pending.set(id, {
        resolve: value => { clearTimeout(timer); resolve(value) },
        reject: error => { clearTimeout(timer); reject(error) }
      })
      chrome.stdio[3].write(JSON.stringify({ id, sessionId, method, params }) + '\0')
    })
  }
  return { send, observers }
}

async function openJourney(browser, origin, id, touch = false, browserContextId, hash = '') {
  const { targetId } = await browser.send('Target.createTarget', { url: 'about:blank', browserContextId })
  const { sessionId } = await browser.send('Target.attachToTarget', { targetId, flatten: true })
  const send = (method, params) => browser.send(method, params, sessionId)
  const posts = [], paused = []
  browser.observers.set(sessionId, ({ method, params }) => {
    if (method === 'Network.requestWillBeSent' && params.request.method === 'POST') posts.push(params.request.postData)
    if (method === 'Fetch.requestPaused') paused.push(params)
  })
  await send('Network.enable')
  await send('Emulation.setDeviceMetricsOverride', { width: touch ? 360 : 1050, height: touch ? 640 : 720, deviceScaleFactor: 1, mobile: touch })
  if (touch) await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 })
  async function evaluate(expression) {
    const result = await send('Runtime.evaluate', { expression, returnByValue: true })
    if (result.exceptionDetails) throw Error(result.exceptionDetails.exception?.description)
    return result.result.value
  }
  const visible = selector => evaluate('!!document.querySelector(' + JSON.stringify(selector) + ')?.getClientRects().length')
  const shown = selector => wait(() => visible(selector), selector)
  async function point(selector, x = .5, y = .5) {
    const rect = await evaluate('(() => { const el = document.querySelector(' + JSON.stringify(selector) +
      '); el.scrollIntoView({block:"nearest"}); return el.getBoundingClientRect().toJSON() })()')
    return { x: rect.left + x * rect.width, y: rect.top + y * rect.height }
  }
  async function input(phase, position) {
    if (touch) await send('Input.dispatchTouchEvent', {
      type: { down: 'touchStart', move: 'touchMove', up: 'touchEnd' }[phase],
      touchPoints: phase === 'up' ? [] : [{ ...position, id: 1 }],
    })
    else await send('Input.dispatchMouseEvent', { ...position, button: 'left', buttons: phase === 'up' ? 0 : 1,
      type: { down: 'mousePressed', move: 'mouseMoved', up: 'mouseReleased' }[phase], clickCount: 1 })
  }
  async function tap(position) {
    await input('down', position)
    await input('up', position)
  }
  async function click(selector) {
    await shown(selector)
    const hit = await wait(async () => {
      const p = await point(selector)
      const onTarget = await evaluate('document.querySelector(' + JSON.stringify(selector) + ').contains(document.elementFromPoint(' + p.x + ',' + p.y + '))')
      return onTarget && p
    }, 'clickable ' + selector)
    await tap(hit)
  }
  async function visit(selector) {
    await click(selector)
    await wait(async () => await visible('#fork-choice') || await visible('#location-room'), 'развилка или вход')
    if (await visible('#fork-choice')) await click('#fork-continue')
    await shown('#location-room')
    if (await visible('#baker-answer')) await click('#baker-answer')
    await click('#room-object')
  }
  async function drag(x, y, dx, dy) {
    const cell = (x, y) => point('#kitchen-table canvas', (x + .5) / 4, (y + .5) / 4)
    const from = await cell(x, y), to = await cell(x + dx, y + dy)
    await input('down', from)
    await input('move', to)
    await input('up', to)
    await sleep(250)
  }
  await send('Page.navigate', { url: origin + '?journey=' + id + hash })
  async function reload() {
    await send('Page.bringToFront')
    const before = (await send('Page.getFrameTree')).frameTree.frame.loaderId
    await send('Page.reload', { ignoreCache: true })
    await wait(async () => (await send('Page.getFrameTree')).frameTree.frame.loaderId !== before, 'reloaded document')
  }
  async function close() {
    await browser.send('Target.closeTarget', { targetId })
    browser.observers.delete(sessionId)
  }
  return { send, evaluate, visible, shown, point, tap, click, visit, drag, posts, paused, close, reload,
    approachNote: async () => { for (const [r,c,dr,dc] of kitchenRoute.slice(1, -1)) await drag(c,r,dc,dr) },
    finish: async () => { const [r,c,dr,dc] = kitchenRoute.at(-1); await drag(c,r,dc,dr); await tap(await point('#kitchen-table canvas', 2.5 / 4, 1.5 / 4)) }, input, touch }
}

async function decorate(tab, vertices) {
  await tab.visit('#enter-baking')
  await tab.click('#baking-cutter')
  const outline = await tab.evaluate('Array.from(document.querySelector(".baking-guide").points, p => [p.x, p.y])')
  const path = []
  for (const [x, y] of outline.slice(0, vertices)) path.push(await tab.point('#baking-cookie', x / 100, y / 100))
  await tab.input('down', path[0])
  for (const p of path.slice(1)) await tab.input('move', p)
  await tab.input('up', path.at(-1))
  assert.ok(await tab.evaluate('document.querySelector(".baking-icing").points.length > 1'))
}

async function verifyBaking(browser, origin, restart, seedLegacy) {
  const links = []
  for (const touch of [false, true]) {
    const id = randomUUID()
    links.push(id)
    await api(id, true)
    const tab = await openKitchen(browser, origin, id, touch)
    await tab.finish()
    await tab.click('#leave-note')
    await decorate(tab, 3)
    await tab.click('#leave-baking')
    await tab.shown('#personal-cafe')
    assert.equal(await tab.evaluate('document.activeElement.id'), 'enter-baking')
    assert.equal((await api(id)).cookies, 1)
    if (!touch) await tab.send('Fetch.enable', { patterns: [{ urlPattern: '*/actions', requestStage: 'Response' }] })
    await decorate(tab)
    if (!touch) {
      const response = await wait(() => tab.paused.shift(), 'baking response')
      assert.equal((await api(id)).cookies, 2)
      await tab.send('Fetch.failRequest', { requestId: response.requestId, errorReason: 'ConnectionReset' })
      await tab.shown('#baking-retry')
      await tab.send('Fetch.disable')
      await tab.click('#leave-baking')
      assert.match(await content(tab, 'balance'), /^1 печенька/)
      await tab.visit('#personal-cafe')
      await tab.shown('#board canvas')
      await tab.click('#leave')
      await tab.visit('#enter-baking')
      await tab.click('#baking-retry')
      await tab.shown('#leave-baking')
      assert.equal(tab.posts.at(-1), tab.posts.at(-2))
    }
    await wait(async () => (await content(tab, 'baking-status')).includes('× 2'), 'baking result')
    await tab.click('#leave-baking')
    await decorate(tab)
    await wait(async () => (await content(tab, 'baking-status')).includes('× 2'), 'repeat baking')
    await tab.click('#leave-baking')
    assert.match(await content(tab, 'balance'), /^2 печеньки/)
    await tab.close()
    console.log('PASS baking by', touch ? 'touch' : 'mouse with lost response')
  }
  const legacy = randomUUID()
  const digits = { latitudeDigits: '1', longitudeDigits: '2' }
  seedLegacy(legacy, { introAction: randomUUID(), kitchenNote: grant.kitchenNote, cookies: 0,
    backpack: ['Записка Дуду', 'Коробка с частями снимка', 'Клубника', 'Билет в музыкальный киоск', 'Фотокапсула',
      'Клавиша', 'Бант', 'Конверт', 'Купон на свидание'],
    cafeOrder: { ...digits, photoPieces: 6, strawberry: true }, photoTicket: digits, kioskKey: digits,
    parkBow: digits, workshopEnvelope: digits, giftOpenedAction: randomUUID(),
    openedHouses: ['capsules', 'post'], souvenirs: { capsules: 'heart', post: 'date' } })
  const before = await api(legacy)
  assert.equal(before.stage, 'postcard')
  assert.equal(before.bakingReward, undefined)
  const late = await openJourney(browser, origin, legacy, false, undefined, '#field')
  await late.shown('#read-workshop-card')
  await decorate(late)
  await wait(async () => (await content(late, 'baking-status')).includes('× 1'), 'legacy baking')
  await late.click('#leave-baking')
  await late.shown('#read-workshop-card')
  assert.match(await content(late, 'balance'), /^1 печенька/)
  await late.close()
  await restart()
  assert.deepEqual(await api(legacy), { ...before, bakingReward: true, cookies: 1 })
  for (const id of links) {
    const saved = await api(id)
    assert.equal(saved.cookies, 2)
    assert.equal(saved.bakingReward, true)
  }
}

async function prepareKitchen(tab, visitCookie) {
  const { click, shown, drag, evaluate, point, input, touch, send, visible, tap, posts } = tab
  const initialPosts = posts.length
  if (!await visible('#room-object')) await click('#enter-kitchen')
  await click('#room-object')
  await shown('#kitchen-table canvas')
  await sleep(350)
  await drag(2, 3, -1, 0)
  if (visitCookie) {
    await click('#kitchen-help')
    assert.match(await evaluate('document.querySelector("#kitchen-hint").textContent'), /выделенный предмет/)
    await click('#kitchen-reset')
    await click('#kitchen-help')
    assert.equal(await evaluate('document.querySelector("#kitchen-hint").textContent'), 'Сдвинь выделенный предмет на клетку влево.')
    await drag(2, 3, -1, 0)
    await drag(1, 3, -1, 0)
    const cookie = await point('#kitchen-table canvas', 2.5 / 4, 3.5 / 4)
    await input('down', cookie)
    if (touch) await send('Input.dispatchTouchEvent', { type: 'touchCancel', touchPoints: [] })
    else {
      const outside = await point('#kitchen-help')
      await input('move', outside)
      await input('up', outside)
    }
    assert.equal(await visible('#cookie-scene'), false)
    await tap(await point('#kitchen-table canvas', 2.05 / 4, 3.05 / 4))
    assert.equal(await visible('#cookie-scene'), false)
    await tap(cookie)
    await shown('#return-to-table')
    assert.equal(await evaluate('document.activeElement.id'), 'return-to-table')
    await click('#return-to-table')
    assert.equal(await evaluate('document.activeElement.id'), 'kitchen-table')
    await drag(0, 3, 1, 0)
  }
  assert.equal(posts.length, initialPosts)
  await tab.approachNote()
}

async function openKitchen(browser, origin, id, touch = false, visitCookie = false) {
  const tab = await openJourney(browser, origin, id, touch)
  await prepareKitchen(tab, visitCookie)
  return tab
}

const grant = { stage: 'field', cookies: 1, backpack: ['Записка Дуду'], kitchenNote: {
  order: 'Забрать торт в кофейне. Только бы не забыть!', latitudeWhole: '-0', longitudeWhole: '+123',
} }

const content = (tab, id) => tab.evaluate('document.getElementById(' + JSON.stringify(id) + ').textContent')

async function checkClue(tab) {
  await tab.shown('#order-form')
  assert.equal(await content(tab, 'order-text'), grant.kitchenNote.order)
  assert.equal(await content(tab, 'latitude'), '-x,□□□□□')
  assert.equal(await content(tab, 'longitude'), '+y23,□□□□□')
}

async function checkOrder(tab) {
  await checkClue(tab)
  assert.equal(await tab.visible('#replay-kitchen'), false)
  await tab.click('#leave-note')
  await tab.shown('#personal-cafe')
  assert.equal(await content(tab, 'balance'), '1 печенька')
  await tab.visit('#personal-cafe')
  await tab.shown('#board canvas')
  await tab.click('#leave')
  await tab.shown('#read-order')
}

async function replayScenario(tab) {
  async function memory() {
    await tab.visit('#kitchen-memory')
    await tab.shown('#memory-item')
    await checkClue(tab)
    assert.equal(await tab.evaluate('document.querySelectorAll("#kitchen-table canvas").length'), 0)
  }
  async function replay() {
    await memory()
    await tab.click('#replay-kitchen')
    await tab.shown('#kitchen-table canvas')
    await sleep(350)
    await tab.drag(2, 3, -1, 0)
    await tab.click('#kitchen-help')
    assert.match(await content(tab, 'kitchen-hint'), /выделенный предмет/)
  }
  await memory()
  await tab.click('#leave-note')
  await tab.shown('#personal-cafe')
  assert.equal(await tab.evaluate('document.activeElement.id'), 'kitchen-memory')
  await replay()
  await tab.click('#leave-kitchen')
  await tab.shown('#personal-cafe')
  await replay()
  await tab.approachNote()
  await tab.finish()
  await tab.shown('#personal-cafe')
  await tab.reload()
  await memory()
  await tab.click('#leave-note')
  await tab.click('#read-order')
  await checkOrder(tab)
}

/** @Description Игрок проходит от чистого вступления до кофейни и может переиграть кухню с одной находкой. */
async function walkFromIntro(tab) {
  if (tab.touch) await tab.send('Emulation.setDeviceMetricsOverride', { width:320, height:568, deviceScaleFactor:1, mobile:true })
  await tab.shown('#arrive-home')
  await tab.click('#arrive-home')
  assert.equal(await content(tab, 'object-label'), 'Постучать')
  await tab.click('#room-object')
  assert.equal(await content(tab, 'room-line'), 'Уже бегу!')
  await tab.shown('#intro')
  assert.equal(await tab.visible('#field'), false)
  await tab.click('#next-line')
  await tab.click('#next-line')
  await tab.click('#follow')
  await tab.shown('#room-object')
  assert.equal(await content(tab, 'object-label'), 'Осмотреть стол')
  const label = await tab.point('#object-label')
  assert.equal(await tab.evaluate('document.elementFromPoint(' + label.x + ',' + label.y + ').closest("button")?.id'), 'room-object')
  assert.equal(await tab.visible('#kitchen-table canvas'), false)
  await tab.click('#room-back')
  await tab.shown('#enter-kitchen')
  for (const step of ['kitchen', 'cafe', 'photo', 'kiosk', 'park', 'workshop']) {
    assert.equal(await tab.visible('#field .route > li#' + step + '-cell'), true, step)
  }
  assert.equal(await content(tab, 'balance'), '1 печенька')
  assert.equal(await tab.evaluate("document.querySelectorAll('#map-cookies .biscuit').length"), 1)
  assert.equal(await content(tab, 'cafe-availability'), 'Закрыта')
  assert.equal(await tab.visible('#personal-cafe'), false)
  assert.equal(await tab.visible('#kitchen-memory'), false)
  await prepareKitchen(tab, true)
  await tab.finish()
  await checkOrder(tab)
  await replayScenario(tab)
  assert.deepEqual(tab.posts.map(body => JSON.parse(body).type), ['confirmIntro', 'completeScene'])
}

async function retryScenario(browser, origin, offline) {
  const id = randomUUID()
  const initial = await api(id, true)
  const tab = await openKitchen(browser, origin, id, offline, true)
  const network = offline => tab.send('Network.emulateNetworkConditions', { offline, latency: 0, downloadThroughput: -1, uploadThroughput: -1 })
  const interceptResponse = () => tab.send('Fetch.enable', { patterns: [{ urlPattern: '*/actions', requestStage: 'Response' }] })
  if (offline) await network(true)
  else await interceptResponse()
  await tab.finish()
  if (offline) assert.deepEqual(await api(id), initial)
  else {
    const first = await wait(() => tab.paused.shift(), 'first POST response')
    assert.equal(first.responseStatusCode, 200)
    assert.deepEqual(await api(id), grant)
    await tab.send('Fetch.failRequest', { requestId: first.requestId, errorReason: 'ConnectionReset' })
  }
  await tab.shown('#note-retry')
  assert.match(await tab.evaluate('document.body.innerText'), /Записка со звездой[\s\S]*Не удалось сохранить находку/)
  assert.equal(await tab.visible('#order-form'), false)
  assert.equal(await tab.visible('#personal-cafe'), false)
  if (offline) {
    await network(false)
    await interceptResponse()
  }
  const retry = await tab.point('#note-retry')
  await tab.tap(retry)
  await tab.tap(retry)
  const repeated = await wait(() => tab.paused.shift(), 'retry response')
  assert.equal(repeated.responseStatusCode, 200)
  assert.deepEqual(tab.posts, [tab.posts[0], tab.posts[0]])
  assert.equal(JSON.parse(tab.posts[0]).type, 'completeScene')
  await tab.send('Fetch.continueRequest', { requestId: repeated.requestId })
  await checkOrder(tab)
  assert.deepEqual(await api(id), grant)
  assert.equal(tab.posts.length, 2)
  console.log(offline ? 'PASS portrait touch, offline before last move, double retry' : 'PASS response lost after independent GET confirmed a saved order')
}

async function verifyKitchen(server, origin, browser) {
  const rehearsal = randomUUID(), gift = randomUUID(), control = randomUUID()
  const initial = { stage: 'intro', cookies: 1, backpack: [] }
  const desktop = await openJourney(browser, origin, rehearsal)
  await walkFromIntro(desktop)
  await desktop.close()
  assert.deepEqual(await api(rehearsal), grant)
  const rehearsalStopped = once(server, 'exit')
  server.kill()
  await rehearsalStopped
  server = await boot()
  const { browserContextId } = await browser.send('Target.createBrowserContext')
  const restored = await openJourney(browser, origin, rehearsal, true, browserContextId)
  await restored.shown('#personal-cafe')
  assert.equal(await restored.visible('#intro'), false)
  await restored.click('#read-order')
  await checkOrder(restored)
  await replayScenario(restored)
  assert.equal(restored.posts.length, 0)
  await restored.close()
  assert.deepEqual(await api(rehearsal), grant)
  assert.deepEqual(await api(gift), initial)
  const phone = await openJourney(browser, origin, gift, true, browserContextId)
  await walkFromIntro(phone)
  await phone.close()
  for (const id of [rehearsal, gift]) assert.deepEqual(await api(id), grant)
  const untouched = await openJourney(browser, origin, control, true, browserContextId)
  await untouched.shown('#arrive-home')
  assert.equal(await untouched.visible('#intro'), false)
  assert.deepEqual(await api(control), initial)
  await untouched.close()
  await browser.send('Target.disposeBrowserContext', { browserContextId })
  console.log('PASS rehearsal by mouse, closed tab, Kora restart, touch restore, fresh gift and isolated control')
  for (const touch of [false, true]) {
    for (const visitCookie of [false, true]) {
      const fresh = randomUUID()
      await api(fresh, true)
      const tab = await openKitchen(browser, origin, fresh, touch, visitCookie)
      await tab.finish()
      await checkOrder(tab)
      if (visitCookie) await replayScenario(tab)
      assert.equal(tab.posts.length, 1)
      assert.deepEqual(await api(fresh), grant)
      await tab.close()
      console.log('PASS kitchen', touch ? 'portrait touch' : 'mouse', visitCookie ? 'with cookie scene' : 'without cookie scene')
    }
  }
  await retryScenario(browser, origin, true)
  await retryScenario(browser, origin, false)
  const id = randomUUID()
  await api(id, true)
  const tabs = [await openKitchen(browser, origin, id), await openKitchen(browser, origin, id)]
  for (const tab of tabs) await tab.send('Fetch.enable', { patterns: [{ urlPattern: '*/actions', requestStage: 'Request' }] })
  await Promise.all(tabs.map(tab => tab.finish()))
  const requests = await Promise.all(tabs.map(tab => wait(() => tab.paused.shift(), 'independent kitchen command')))
  await Promise.all(tabs.map((tab, i) => tab.send('Fetch.continueRequest', { requestId: requests[i].requestId })))
  for (const tab of tabs) {
    await checkOrder(tab)
    assert.equal(tab.posts.length, 1)
  }
  assert.notEqual(JSON.parse(tabs[0].posts[0]).actionId, JSON.parse(tabs[1].posts[0]).actionId)
  assert.deepEqual(await api(id), grant)
  const stopped = once(server, 'exit')
  server.kill()
  await stopped
  await boot(true)
  assert.deepEqual(await api(id), grant)
  for (const tab of tabs) {
    await tab.reload()
    await tab.click('#read-order')
    await checkOrder(tab)
    assert.equal(tab.posts.length, 1)
  }
  console.log('PASS independent tabs, same order and cafe after Kora restart')
}

try {
  mkdirSync(data)
  execFileSync('tar', ['-xf', resolve(distributions, archive), '-C', temporary])
  let server = await boot()
  const port = await unusedPort()
  const startFrontend = async () => {
    frontend = await preview({ root: resolve('client'), configFile: false, preview: {
      host: '127.0.0.1', port, strictPort: true, allowedHosts: ['park.test'], proxy: { '/api/journeys': backend },
    } })
  }
  await startFrontend()
  const origin = lan ? 'http://park.test:' + port + '/' : frontend.resolvedUrls.local[0]
  const browser = await connectChrome()
  const playRoute = rehearse ? async id => {
    const player = await openJourney(browser, origin, id)
    try {
      await playGiftRoute(player, prepareKitchen, wait)
    } finally {
      await player.close()
    }
  } : undefined
  const restart = async edition => {
    const stopped = once(server, 'exit')
    server.kill()
    await stopped
    server = await boot(true, edition)
  }
  const seedLegacy = (id, record) => writeFileSync(join(data, id + '.json'), JSON.stringify(record), { flag: 'wx' })
  if (lan) {
    const id = randomUUID()
    await earnEnvelope(id, api, backend, ['kitchen', 'cafe', 'photo', 'kiosk'])
    const tab = await openJourney(browser, origin, id, true)
    await tab.shown('#personal-park')
    assert.equal(await tab.evaluate('window.isSecureContext'), false)
    await playPark(tab, true)
    assert.ok((await api(id)).parkBow)
    const finaleId = randomUUID()
    await earnEnvelope(finaleId, api, backend)
    const player = await openJourney(browser, origin, finaleId, true)
    await player.visit('#read-workshop-card')
    await player.click('#prepare-finale')
    await player.shown('#map')
    await player.click('#found')
    await player.click('#card-bow')
    await player.shown('#memory img')
    await player.click('#memory .back')
    await player.click('#show-hint')
    await player.click('#hint .back')
    await player.send('Fetch.enable', { patterns: [{ urlPattern: '*/actions', requestStage: 'Response' }] })
    await player.click('#open-gift')
    const lost = await wait(() => player.paused.shift(), 'открытка сохранена')
    assert.equal(lost.responseStatusCode, 200)
    await player.send('Fetch.failRequest', { requestId: lost.requestId, errorReason: 'ConnectionReset' })
    await player.send('Fetch.disable')
    await player.click('#retry-save')
    await player.shown('#postcard')
    assert.equal((await api(finaleId)).stage, 'postcard')
    await player.reload()
    await player.shown('#postcard')
    await player.click('#return-field')
    await player.shown('#read-workshop-card')
    console.log('PASS touch park, ribbons, HTTP finale, lost response, reload and return to field')
  } else if (collection) await verifyCollection({ origin, backend, browser, openJourney, api, wait, restart, temporary, unusedPort,
    playRoute: tab => playGiftRoute(tab, prepareKitchen, wait, { collectBonus: true }), decorate })
  else if (baking) await verifyBaking(browser, origin, restart, seedLegacy)
  else if (post) await verifyPost({ origin, browser, openJourney, api, wait, restart, seedLegacy, temporary, unusedPort, backend })
  else if (cinema) await verifyCinema({ origin, browser, openJourney, api, backend, wait, restart, temporary, unusedPort, seed: seedLegacy })
  else if (capsules) await verifyCapsules({ origin, browser, openJourney, api, backend, wait, restart, seedLegacy })
  else if (finaleOnly) await verifyFinale({ origin, browser, openJourney, api, backend, wait, playRoute, disconnect: async () => {
    await frontend.close()
    frontend = undefined
  }, reconnect: startFrontend, restart })
  else await verifyKitchen(server, origin, browser)
} finally {
  await Promise.all([...children].map(async child => {
    const stopped = once(child, 'exit')
    child.kill()
    await stopped
  }))
  if (frontend) await frontend.close()
  rmSync(temporary, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 })
}
