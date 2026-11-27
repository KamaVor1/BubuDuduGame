import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { loadBundle, prepareFinale, resumeFinale, returnPath } from '../src/adapter/finale.ts'

/** @Description Три непустых материала одной версии образуют комплект для выбранной личной ссылки. */
test('oneVersionSuppliesThreeNonemptyMaterials', async t => {
  const fields = { version: 'demo-next', latitude: '-00.01000', longitude: '+023.00100' }
  const requests = []
  const image = 'data:image/png;base64,dGVzdA=='
  let missing = true
  t.mock.method(globalThis, 'fetch', async path => {
    requests.push(path)
    const name = path.split('/').at(-1)
    return Response.json(name === 'finale' ? fields : { text: name === 'hint' && missing ? ' ' : name, image })
  })
  await assert.rejects(loadBundle('A'), /пуст/)
  missing = false
  const bundle = await loadBundle('A')
  assert.deepEqual(bundle, { ...fields, journeyId: 'a', postcardImage: image, materials: { riddle: 'riddle', hint: 'hint', postcard: 'postcard' } })
  assert.deepEqual(requests.slice(4), ['/api/journeys/A/finale', ...['riddle', 'hint', 'postcard'].map(
    name => '/api/journeys/A/finale/demo-next/' + name)])
  assert.notEqual(returnPath('a'), returnPath('b'))
  assert.equal(returnPath('A'), returnPath('a'))
})

/** @Description Клиент отклоняет версию с кириллицей, управляющим символом или сегментом пути до запроса материалов. */
test('unsafeManifestVersionStopsBeforeMaterialDownloads', async t => {
  let version
  const fetch = t.mock.method(globalThis, 'fetch', async () => Response.json({ version, latitude: '+1.00000', longitude: '+2.00000' }))
  for (version of ['подарок', 'bad\nheader', '..', 'a/b']) await assert.rejects(loadBundle('a'), /бланк/)
  assert.equal(fetch.mock.callCount(), 4)
})

/** @Description Две вкладки сохраняют версию один раз. При обрыве экрана и сбое проверки обновления доступен прежний финал. */
test('concurrentPreparationKeepsVerifiedVersionOnFailedUpdate', async t => {
  const id = 'a'
  const path = returnPath(id)
  const art = { edition: 'classic', dudu: '/dudu', images: { saucer: '/s', strawberry: '/f', key: '/k', bow: '/b' } }
  const alternate = { ...art, edition: 'alternate', images: { ...art.images, bow: '/bad' } }
  const pages = new Map()
  const writes = []
  const cache = {
    match: async key => pages.get(key)?.clone(),
    put: async (key, value) => { writes.push(key); pages.set(key, value) },
    delete: async key => pages.delete(key)
  }
  let queue = Promise.resolve()
  const locks = { request(key, callback) {
    assert.equal(key, path)
    const result = queue.then(callback)
    queue = result.catch(() => {})
    return result
  } }
  const storage = { open: async () => cache, match: cache.match }
  const redirects = []
  const location = { search: '?journey=a', replace: path => redirects.push(path) }
  for (const [name, value] of Object.entries({
    caches: storage, window: { caches: storage }, location,
    localStorage: { getItem: () => '{"stage":"at-box"}' },
    createImageBitmap: async blob => {
      if (await blob.text() === 'broken') throw Error('Image decode failed')
      return { close() {} }
    },
    navigator: { locks, serviceWorker: { register: async () => {}, controller: {} } }
  })) {
    const previous = Object.getOwnPropertyDescriptor(globalThis, name)
    Object.defineProperty(globalThis, name, { configurable: true, value })
    t.after(() => previous ? Object.defineProperty(globalThis, name, previous) : delete globalThis[name])
  }
  const template = await readFile(new URL('../public/finale-return.html', import.meta.url), 'utf8')
  const dialogue = await readFile(new URL('../public/dialogue.js', import.meta.url), 'utf8')
  let version = 'first', truncate = false, failReadback = false, manifestReads = 0
  let broken = true
  t.mock.method(globalThis, 'fetch', async url => {
    if (url.endsWith('/finale')) {
      manifestReads++
      return Response.json({ version, latitude: '-00.01000', longitude: '+023.00100' })
    }
    if (url === '/finale-return.html')
      return new Response(truncate ? template.slice(0, template.lastIndexOf('<script>')) : template)
    if (url === '/dialogue.js') return new Response(dialogue)
    if (url === path + '&verify=1') return failReadback ? new Response('incomplete') : cache.match(url)
    if ([...Object.values(art.images), art.dudu, '/bad'].includes(url))
      return new Response(broken && url === '/bad' ? 'broken' : url, { headers: { 'Content-Type': 'image/png' } })
    return Response.json({ text: version + '/' + url.split('/').at(-1), image: 'data:image/png;base64,dGVzdA==' })
  })
  await Promise.all([prepareFinale(id, art), prepareFinale(id, art)])
  assert.equal(manifestReads, 2)
  assert.deepEqual(writes, [path + '&verify=1', path])
  const first = await (await cache.match(path)).text()
  assert.ok(first.includes(dialogue))
  assert.ok(!first.includes('src="/dialogue.js"'))
  version = 'second'
  truncate = true
  await assert.rejects(prepareFinale(id, art), /экран возврата/)
  assert.equal(writes.length, 2)
  truncate = false
  failReadback = true
  await assert.rejects(prepareFinale(id, art), /проверить сохранение/)
  assert.equal(await (await cache.match(path)).text(), first)
  assert.deepEqual([...pages.keys()], [path])
  failReadback = false
  await prepareFinale(id, art)
  assert.equal((await cache.match(path)).headers.get('X-Finale-Version'), 'second')
  const classic = await (await cache.match(path)).text()
  await assert.rejects(prepareFinale(id, alternate), /прочитать рисунок/)
  assert.equal(await (await cache.match(path)).text(), classic)
  broken = false
  await prepareFinale(id, alternate)
  const saved = await cache.match(path)
  assert.equal(saved.headers.get('X-Finale-Art'), 'alternate')
  const embedded = (await saved.text()).match(/<script type="application\/json" id="bundle">(.*?)<\/script>/s)
  assert.equal(JSON.parse(embedded[1]).dudu, 'data:image/png;base64,' + Buffer.from(art.dudu).toString('base64'))
  assert.deepEqual(JSON.parse(embedded[1]).images, Object.fromEntries(
    Object.entries(alternate.images).map(([item, source]) =>
      [item, 'data:image/png;base64,' + Buffer.from(source).toString('base64')])
  ))
  pages.get(path).headers.set('X-Finale-Template', 'old')
  truncate = true
  const readsBeforeUpgrade = manifestReads
  assert.equal(await resumeFinale(id, false, alternate), true)
  assert.equal(manifestReads, readsBeforeUpgrade + 1)
  assert.equal(await resumeFinale(id, false, art), true)
  assert.equal(manifestReads, readsBeforeUpgrade + 1)
  location.search += '&art=classic'
  assert.equal(await resumeFinale(id, false, art), false)
  assert.deepEqual(redirects, [path, path])
  assert.equal((await cache.match(path)).headers.get('X-Finale-Art'), 'alternate')
  truncate = false
  await prepareFinale(id, alternate)
  version = 'third'
  assert.equal(await resumeFinale(id, false, { ...alternate, version }), true)
  assert.equal((await cache.match(path)).headers.get('X-Finale-Version'), 'third')
})
