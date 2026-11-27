import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { registerHooks } from 'node:module'
import { selectKeepsakes } from '../src/container/keepsakes.ts'
import { loadGiftKit } from '../scripts/gift-kit.mjs'

/** @Description В обоих комплектах каждый предмет имеет собственный рисунок, старая ссылка открывает основной комплект. */
test(async function switchesEveryKeepsakeWithoutChangingItsIdentity() {
  const classic = selectKeepsakes(null)
  const alternate = selectKeepsakes('alternate')
  assert.deepEqual(selectKeepsakes('unknown'), classic)
  const items = ['saucer', 'strawberry', 'key', 'bow']
  const images = new Set()
  for (const set of [classic, alternate]) {
    assert.deepEqual(Object.keys(set), items)
    for (const item of items) {
      const image = await readFile(new URL(set[item]))
      assert.equal(image.toString('ascii', 1, 4), 'PNG')
      images.add(image.toString('base64'))
    }
  }
  assert.equal(images.size, 8)
})

/** @Description Точка входа выбирает комплект по ссылке и передаёт рисунки своим сценам, карточкам и образцу бирки. */
test(async function bootstrapUsesSelectedArtInScenesCardsAndTag(t) {
  // Run the real entry point. Substitute only the modules which start canvas games or need a browser loader.
  const substitutes = new Map([
    ['style.css', ''],
    ['house-registry.ts', 'export const houses = []'],
    ['shell.ts', 'export const shells = []; export class GameShell { constructor(...args) { shells.push(args) } }'],
    ['board-scene.ts', 'export const mountBoard = (...args) => args.at(-1)'],
    ['park-scene.ts', 'export const mountPark = (...args) => args.at(-1)'],
    ['kitchen-scene.ts', 'export const mountKitchen = (...args) => args.at(-1)'],
    ['photo-scene.ts', 'export const mountPhoto = (scene, photo) => photo'],
    ['kiosk-scene.ts', 'export const mountKiosk = () => {}; export const mountClue = (scene, clue) => clue'],
  ])
  const hooks = registerHooks({ resolve(specifier, context, nextResolve) {
    if (specifier === 'virtual:gift-kit-assets') return { shortCircuit: true, url: specifier }
    return nextResolve(specifier, context)
  }, load(url, context, nextLoad) {
    if (url === 'virtual:gift-kit-assets') return { format: 'module', shortCircuit: true,
      source: 'export const asset = name => new URL(name, ' + JSON.stringify(new URL('../src/assets/', import.meta.url)) + ').href' }
    const name = new URL(url).pathname.split('/').at(-1)
    if (substitutes.has(name)) return { format: 'module', shortCircuit: true, source: substitutes.get(name) }
    return nextLoad(url, context)
  } })
  t.after(() => hooks.deregister())
  const { shells } = await import('../src/adapter/shell.ts')
  const html = await readFile(new URL('../index.html', import.meta.url), 'utf8')
  const items = ['saucer', 'strawberry', 'key', 'bow']
  const cards = ['kitchen-note', 'cafe-card', 'kiosk-card', 'park-card']
  const sections = new Map()
  for (const [, id, content] of html.matchAll(/<section id="([^"]+)"[^>]*>([\s\S]*?)<\/section>/g)) {
    const images = Array.from(content.matchAll(/<img\b[^>]*\bdata-keepsake="([^"]+)"[^>]*>/g),
      ([, item]) => ({ item, src: '' }))
    sections.set(id, { hidden: true, images })
  }
  const images = Array.from(sections.values()).flatMap(section => section.images)
  globalThis.document = {
    documentElement: { style: { setProperty() {} } },
    querySelectorAll: selector => images.filter(({ item }) => selector === `img[data-keepsake="${item}"]`),
    getElementById: id => sections.get(id),
  }
  t.after(() => { delete globalThis.document; delete globalThis.location })

  t.after(() => { delete globalThis.__GIFT_KIT__ })
  for (const [id, search] of [['classic', '?journey=first'], ['alternate', '?journey=next'],
    ['alternate', '?journey=old&art=classic'], ['classic', '?tag-sample&art=alternate']]) {
    const kit = loadGiftKit(id).publicKit
    globalThis.__GIFT_KIT__ = kit
    globalThis.location = new URL('https://game.test/' + search)
    const expected = selectKeepsakes(location.searchParams.get('art') ?? globalThis.__GIFT_KIT__.id)
    images.forEach(image => { image.src = '' })
    const previousShells = shells.length
    await import('../src/container/main.ts' + search)
    for (const [index, card] of cards.entries()) {
      assert.deepEqual(sections.get(card).images.map(image => image.src), [expected[items[index]]], card)
    }
    const tag = sections.get('tag-sample')
    assert.deepEqual(tag.images.map(image => image.src), items.map(item => expected[item]))
    if (location.searchParams.has('tag-sample')) {
      assert.equal(tag.hidden, false)
      assert.equal(shells.length, previousShells)
    } else {
      assert.equal(tag.hidden, true)
      assert.equal(shells.length, previousShells + 1)
      const [, board, , park, , kitchen, journey, openPhoto, , openClue, bonusPhoto] = shells.at(-1)
      assert.equal(journey, location.searchParams.get('journey'))
      assert.ok(openPhoto().image.endsWith('/' + kit.photo.image))
      assert.deepEqual(openPhoto().dudu, kit.photo.dudu)
      assert.ok(bonusPhoto.image.endsWith('/' + kit.bonusPhoto.image))
      assert.ok(openClue().recording.endsWith('/' + kit.clue.recording))
      assert.equal(openClue().transcript, kit.clue.transcript)
      assert.equal(board(), expected.strawberry)
      assert.equal(park(), expected.bow)
      assert.equal(kitchen(), expected.saucer)
    }
  }
})
