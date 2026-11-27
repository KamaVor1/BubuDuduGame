import { test } from 'node:test'
import assert from 'node:assert/strict'
import { PhotoInspection, PhotoPuzzle } from '../src/domain/photo.ts'
import { selectPhoto } from '../src/container/photo-sets.ts'
import { mountPhoto } from '../src/adapter/photo-scene.ts'

/** @Description Двадцать фрагментов перемешаны, повторный выбор отменяется, обмен меняет только выбранную пару. */
test(function swapsSelectedPiecesOnly() {
  const puzzle = new PhotoPuzzle(() => 0.25)
  const before = [...puzzle.pieces]
  assert.deepEqual([...before].sort((a,b) => a-b), Array.from({length:20}, (_,i) => i))
  assert.ok(before.every((piece, position) => piece !== position))
  puzzle.choose(2)
  assert.equal(puzzle.selected, 2)
  puzzle.choose(2)
  assert.equal(puzzle.selected, null)
  assert.deepEqual(puzzle.pieces, before)
  puzzle.choose(3)
  puzzle.choose(0)
  assert.equal(puzzle.selected, null)
  assert.deepEqual(puzzle.pieces, [before[3], before[1], before[2], before[0], ...before.slice(4)])
})

/** @Description Осмотр открывается только при совпадении всех позиций, готовый снимок сохраняет порядок. */
test(function solvesOnlyInOriginalOrder() {
  const puzzle = new PhotoPuzzle()
  for (let i = 0; i < puzzle.pieces.length; i++) {
    if (puzzle.pieces[i] === i) continue
    assert.equal(puzzle.solved, false)
    puzzle.choose(i)
    puzzle.choose(puzzle.pieces.indexOf(i))
  }
  assert.equal(puzzle.solved, true)
  puzzle.choose(0)
  assert.equal(puzzle.selected, null)
})

/** @Description Каждому демонстрационному снимку соответствует своя область Дуду внутри изображения. */
test(function keepsTargetWithItsPhoto() {
  const picnic = selectPhoto(null), bakery = selectPhoto('bakery')
  assert.notEqual(picnic.image, bakery.image)
  assert.notDeepEqual(picnic.dudu, bakery.dudu)
  for (const { dudu } of [picnic, bakery]) {
    assert.ok(dudu.x >= 0 && dudu.width > 0 && dudu.x + dudu.width <= 1)
    assert.ok(dudu.y >= 0 && dudu.height > 0 && dudu.y + dudu.height <= 1)
  }
})

/** @Description Выбор и незавершённые обмены оставляют осмотр закрытым, после последнего обмена кнопка открывает выбранный снимок. */
test(function inspectButtonRevealsPhotoOnlyAfterLastSwap(t) {
  function element() {
    return Object.assign(new EventTarget(), {
      style: { setProperty() {} }, focus() {}, setAttribute(name, value) { this[name] = value },
      replaceChildren(...children) { this.children = children },
      click() { this.dispatchEvent(new Event('click')) },
    })
  }
  const grid = element(), inspect = element(), image = element()
  const nodes = { '#photo-grid': grid, '#photo-guide': element(), '#inspect-photo': inspect, '#whole-photo': image }
  const node = selector => nodes[selector] ??= element()
  const area = node('#photo-area')
  let captured
  area.setPointerCapture = id => { captured = id }
  area.releasePointerCapture = id => { assert.equal(captured, id); captured = undefined }
  area.hasPointerCapture = id => captured === id
  const bounds = {left: 40, top: 60, width: 300, height: 200}
  image.getBoundingClientRect = () => bounds
  node('#photo-lens').offsetWidth = 82
  let resizeImage
  const originalObserver = globalThis.ResizeObserver
  globalThis.ResizeObserver = class {
    constructor(callback) { this.callback = callback }
    observe(observed) { assert.equal(observed, image); resizeImage = this.callback }
    disconnect() { resizeImage = undefined }
  }
  t.after(() => {
    if (originalObserver === undefined) delete globalThis.ResizeObserver
    else globalThis.ResizeObserver = originalObserver
  })
  const originalDocument = globalThis.document
  let touchTarget
  globalThis.document = { createElement: element, elementFromPoint: () => touchTarget }
  function tap(button) {
    touchTarget = button
    button.contains = element => element === button
    const touch = { identifier: 1, clientX: 100, clientY: 160 }
    button.dispatchEvent(Object.assign(new Event('touchstart', { cancelable: true }),
      { touches: [touch], targetTouches: [touch], changedTouches: [touch] }))
    const end = Object.assign(new Event('touchend', { cancelable: true }),
      { touches: [], targetTouches: [], changedTouches: [touch] })
    button.dispatchEvent(end)
    assert.equal(end.defaultPrevented, true)
  }
  t.after(() => {
    if (originalDocument === undefined) delete globalThis.document
    else globalThis.document = originalDocument
  })
  // With this shuffle, the next piece to place always starts in the last slot.
  t.mock.method(Math, 'random', () => 0)
  const photo = selectPhoto('bakery')
  let flips = 0
  const mounted = mountPhoto({ querySelector: node }, photo, () => { flips++ })
  node('#flip-ticket').click()
  assert.equal(flips, 0)
  function assertInspectionLocked() {
    assert.equal(inspect.hidden, true)
    inspect.click()
    assert.equal(image.hidden, true)
    assert.equal(grid.hidden, false)
  }
  assertInspectionLocked()
  assert.equal(grid.children.length, 20)
  for (const tile of grid.children.slice(0, -1)) {
    tile.click()
    assert.equal(tile['aria-pressed'], 'true')
    assertInspectionLocked()
    grid.children.at(-1).click()
  }
  assert.equal(inspect.hidden, false)
  assert.equal(image.hidden, true)
  inspect.click()
  assert.equal(image.hidden, false)
  assert.equal(image.src, photo.image)
  assert.equal(image.alt, photo.description)
  assert.equal(grid.hidden, true)
  node('#photo-target').click()
  node('#flip-ticket').click()
  assert.equal(flips, 0)
  function pointer(type, x, y) {
    area.dispatchEvent(Object.assign(new Event(type), {pointerId: 7, clientX: x, clientY: y, button: 0}))
  }
  const target = node('#photo-target')
  for (const end of ['pointercancel', 'pointerleave', 'pointerup', 'lostpointercapture']) {
    pointer('pointerdown', 320, 240)
    assert.equal(target.hidden, true)
    pointer(end, 320, 240)
    pointer('pointermove', 100, 160)
    assert.equal(target.hidden, true)
  }
  const help = node('#photo-help')
  tap(help)
  assert.equal(help.hidden, false)
  assert.equal(node('#photo-region').hidden, false)
  pointer('pointerdown', 320, 240)
  pointer('pointermove', 100, 160)
  pointer('pointerup', 100, 160)
  tap(help)
  assert.equal(help.hidden, true)
  assert.equal(target.hidden, false)
  assert.equal(node('#photo-lens').hidden, false)
  bounds.width = 150
  bounds.height = 100
  resizeImage()
  const lens = node('#photo-lens')
  assert.equal(lens.style.left, '0px')
  assert.equal(lens.style.top, '18px')
  assert.equal(lens.style.backgroundSize, '300px 200px')
  assert.equal(lens.style.backgroundPosition, '-19px -59px')
  tap(target)
  assert.equal(node('#ticket-front').hidden, false)
  assert.equal(flips, 0)
  node('#flip-ticket').click()
  node('#flip-ticket').click()
  assert.equal(flips, 1)
  image.removeAttribute = () => {}
  mounted.close()

  const next = mountPhoto({ querySelector: node }, photo, () => { flips++ })
  for (const tile of grid.children.slice(0, -1)) {
    tile.click()
    grid.children.at(-1).click()
  }
  inspect.click()
  pointer('pointerdown', 70, 110)
  assert.equal(captured, 7)
  assert.equal(target.hidden, false)
  next.close()
  assert.equal(captured, undefined)
  assert.equal(resizeImage, undefined)
  pointer('pointerdown', 180, 150)
  pointer('pointermove', 180, 150)
  assert.equal(captured, undefined)
  assert.equal(target.hidden, false)
  target.click()
  node('#flip-ticket').click()
  assert.equal(node('#ticket-front').hidden, true)
  assert.equal(flips, 1)
})

/** @Description На каждом снимке область Дуду открывает билет, две последовательные подсказки сначала обозначают участок, затем открывают билет. */
test(function bothPhotosSupportUnaidedAndGuidedSearch() {
  for (const name of ['picnic', 'bakery']) {
    const { dudu } = selectPhoto(name)
    const search = new PhotoInspection(dudu)
    search.inspect(0, 0)
    search.take()
    assert.equal(search.found, false)
    search.inspect(dudu.x + dudu.width / 2, dudu.y + dudu.height / 2)
    search.take()
    assert.equal(search.found, true)
    const guided = new PhotoInspection(dudu)
    guided.hint()
    assert.equal(guided.hintLevel, 1)
    assert.equal(guided.ticketVisible, false)
    guided.hint()
    guided.inspect(0, 0)
    assert.equal(guided.ticketVisible, true)
    assert.equal(guided.found, false)
    guided.take()
    assert.equal(guided.found, true)
  }
})
