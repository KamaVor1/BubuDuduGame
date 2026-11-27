import assert from 'node:assert/strict'
import { setTimeout as sleep } from 'node:timers/promises'

import { CafeAttempt } from '../src/service/cafe.ts'
import { melodies } from '../src/domain/kiosk.ts'
import { Workshop, tracePath } from '../src/domain/workshop.ts'
import { hint } from '../src/domain/board.ts'

async function cafe(page, wait) {
  await page.click('#personal-cafe')
  await page.click('#fork-turn')
  await page.click('#room-object')
  await page.click('#leave-baking')
  await page.click('#personal-cafe')
  await page.click('#baker-answer')
  assert.match(await page.evaluate("document.querySelector('#room-line').textContent"), /Мужчина в цилиндре/)
  await page.click('#room-object')
  await page.shown('#board canvas')
  const attempt = new CafeAttempt({ sceneId: 'cafe', attemptId: 1 })
  while (attempt.ready) {
    const [from, to] = hint(attempt.board)
    Array.from(attempt.move(from, to))
    await wait(() => page.evaluate("!document.getElementById('hint').disabled"), 'cafe move ready')
    const tile = ({ row, col }) => page.point('#board canvas', (col + .5) / 6, (row + .5) / 6)
    await page.input('down', await tile(from))
    await sleep(55)
    const target = await tile(to)
    await page.input('move', target)
    await sleep(55)
    await page.input('up', target)
    await wait(() => page.evaluate("Number(document.querySelector('#fragments').textContent) === " + attempt.fragments), 'обрывки в ящиках')
  }
  await page.click('#leave-card')
}

async function photo(page) {
  await page.visit('#enter-photo')
  for (let i = 0; i < 20; i++) {
    const pieces = await page.evaluate("Array.from(document.querySelectorAll('#photo-grid button'), b => Number(b.ariaLabel.split(' ').at(-1)) - 1)")
    if (pieces[i] === i) continue
    const tile = position => '#photo-grid button:nth-child(' + (position + 1) + ')'
    await page.click(tile(i))
    await page.click(tile(pieces.indexOf(i)))
  }
  await page.click('#inspect-photo')
  await page.click('#photo-help')
  await page.click('#photo-help')
  await page.click('#photo-target')
  await page.click('#flip-ticket')
  await page.click('#leave-ticket')
}

async function kiosk(page, wait) {
  await page.evaluate(`window.sampleKeys = [];
    new MutationObserver(entries => {
      for (const key of new Set(entries.map(entry => entry.target))) {
        if (key.matches('[data-key].lit')) window.sampleKeys.push(key.dataset.key)
      }
    }).observe(document.querySelector('#music-kiosk'), { subtree: true, attributes: true, attributeFilter: ['class'] })`)
  await page.shown('#enter-kiosk')
  await page.tap(await page.point('#kiosk-cell', .5, .01))
  await page.click('#fork-continue')
  await page.click('#room-object')
  for (const { length } of melodies) {
    await wait(() => page.evaluate("sampleKeys.length >= " + length + " && !document.querySelector('[data-key]').disabled"), 'kiosk sample')
    const keys = await page.evaluate('sampleKeys.splice(0).slice(-' + length + ')')
    for (const key of keys) await page.click('[data-key="' + key + '"]')
  }
  await page.click('#leave-key')
}

export async function playPark(page, collectBonus) {
  // Observe the runner for jump timing. All movement comes from mouse input.
  await page.evaluate(`(() => {
    const bind = Function.prototype.bind
    Function.prototype.bind = function (owner, ...args) {
      if (owner?.scene && owner.loop && this === owner.step) {
        window.parkGame = owner
        owner.events.on('poststep', () => {
          const scene = owner.scene.keys.park
          if (scene?.dudu && !scene.finished && scene.runner?.body && !scene.dudu.visible && !scene.balloons.visible) {
            window.duduEscaped = true
          }
        })
        Function.prototype.bind = bind
      }
      return Reflect.apply(bind, this, [owner, ...args])
    }
  })()`)
  await page.visit('#personal-park')
  await page.shown('#park-course canvas')
  const point = await page.point('#park-course canvas')
  const jumps = [[192, 60], [420, 350], [687, 'duck'], [1498, 100], [2204, 200]]
  if (collectBonus) jumps.push([3008, 380])
  jumps.push([4198, 115], [5588, 340], [6678, 320], [7808, 370], [8868, 150], [9958, 370], [11138, 260], [12358, 410])
  for (const [position, hold] of jumps) {
    const deadline = Date.now() + 52000
    while (!(await page.evaluate('window.parkGame?.scene.keys.park?.runner?.body?.center.x >= ' + position))) {
      if (Date.now() >= deadline) throw Error('Runner did not reach jump at ' + position)
      await sleep(16)
    }
    if (hold === 'duck') {
      const before = await page.evaluate("document.querySelector('#park-ribbons').textContent")
      assert.match(before, /[1-9]/, 'airborne ribbons collected')
      assert.ok(await page.evaluate("document.querySelector('.park-runner').naturalWidth >= 300"))
      await page.click('#park-duck')
      await page.shown('.park-runner.ducking')
      await sleep(520)
      assert.notEqual(await page.evaluate("document.querySelector('#park-ribbons').textContent"), before)
      continue
    }
    await page.input('down', point)
    await sleep(hold)
    await page.input('up', point)
  }
  await page.shown('#park-card')
  assert.equal(await page.evaluate('window.duduEscaped'), true)
  await page.click('#leave-bow')
}

/** @Description Чистая ссылка проходит все шесть сцен мышью и получает конверт без посещения домиков. */
export async function playGiftRoute(page, prepareKitchen, wait, { collectBonus = false } = {}) {
  await page.send('Page.bringToFront')
  await page.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] })
  await page.visit('#arrive-home')
  await page.click('#next-line')
  await page.click('#next-line')
  await page.click('#follow')
  await page.shown('#room-object')
  await prepareKitchen(page, false)
  await page.finish()
  await page.click('#leave-note')
  await cafe(page, wait)
  await photo(page)
  await kiosk(page, wait)
  await playPark(page, collectBonus)
  await page.visit('#enter-workshop')
  const mechanism = new Workshop()
  do {
    const { route, side } = mechanism.lock
    for (const [i, cell] of route.entries()) {
      const dir = delta => [-side, 1, side, -1].indexOf(delta)
      const inlet = i ? dir(route[i - 1] - cell) : 3
      const outlet = i === route.length - 1 ? 1 : dir(route[i + 1] - cell)
      while (!mechanism.tiles[cell].includes(inlet) || !mechanism.tiles[cell].includes(outlet)) {
        await page.click('#workshop-grid button:nth-child(' + (cell + 1) + ')')
        mechanism.rotate(cell)
      }
    }
    assert.ok(tracePath(mechanism.tiles).complete)
    await page.click('#open-envelope')
  } while (mechanism.advance())
  // Arrange the eight scraps with the same arrow controls a keyboard player uses.
  await page.shown('.letter-board')
  await page.evaluate(`(() => {
    const pieces = [...document.querySelectorAll('[data-piece]')]
    const pos = b => [parseFloat(b.style.left)*10,parseFloat(b.style.top)*7.6]
    function near(i, tx, ty) {
      const b=pieces[i]
      b.focus()
      for(let n=0;n<200;n++) {
        const [x,y]=pos(b), dx=tx-x, dy=ty-y
        if(Math.abs(dx)<12 && Math.abs(dy)<12) break
        const key=Math.abs(dx)>Math.abs(dy) ? (dx>0?'ArrowRight':'ArrowLeft') : (dy>0?'ArrowDown':'ArrowUp')
        b.dispatchEvent(new KeyboardEvent('keydown',{key,bubbles:true}))
      }
    }
    near(0,80,60)
    for(let i=1;i<8;i++){
      const [x,y]=pos(pieces[0])
      near(i,x+(i%4)*200,y+(i>>2)*146)
    }
  })()`)
  await page.click('#read-assembled-note')
  await page.evaluate(`(() => {
    const form = document.querySelector('.cipher-form')
    const [a,b] = form.querySelector('.equations').textContent.split('\\n').map(s => Number(s.split('=')[1].trim().replace(',','.')))
    const x=(a+4*b-8)/13
    form.elements.x.value=String(x)
    form.elements.y.value=String(2*b-5*x)
  })()`)
  await page.click('.cipher-form .primary')
  await page.shown('#envelope-card')
  assert.deepEqual(page.posts.map(body => JSON.parse(body).sceneId ?? 'intro'),
    ['intro', 'kitchen', 'cafe', 'photo', 'kiosk', 'park', 'workshop'])
  console.log('PASS six scenes from a clean journey to the envelope by mouse')
}
