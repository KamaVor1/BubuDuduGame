import Phaser from 'phaser'
import { drawMagician } from './magician.ts'
import { banks, benches, clearRun, gaps, park, parkHelp, ribbonTrails, scooterCrossing, upperPath, worldWidth } from '../domain/park.ts'
import type { ParkAttempt } from '../service/park.ts'
import type { AttemptResult } from '../shared/attempt.ts'

type ParkResult = Extract<AttemptResult, { sceneId: 'park' }>
type Display = (result?: ParkResult) => void

class ParkScene extends Phaser.Scene {
  private runner?: Phaser.Physics.Arcade.Sprite
  private finished = false
  private closed = false
  private listeners = new AbortController()
  private attempt: ParkAttempt
  private display: Display
  private photo?: Phaser.GameObjects.Text
  private bow?: Phaser.GameObjects.Image
  private extension?: Phaser.GameObjects.Rectangle
  private extensionCollider?: Phaser.Physics.Arcade.Collider
  private rider!: Phaser.GameObjects.Graphics
  private birds!: Phaser.GameObjects.Graphics
  private magician!: Phaser.GameObjects.Image
  private dudu!: Phaser.GameObjects.Image
  private balloons!: Phaser.GameObjects.Graphics
  private escapeLead = 0
  private landscape!: Phaser.GameObjects.TileSprite
  private bell?: AudioContext
  private bellRang = false
  private chaseTime = 0
  private riderYielding = false
  private duckUntil = 0
  private sprintUntil = 0
  private leadGained = 0
  private ribbonsInWind!: Phaser.GameObjects.Graphics
  private reducedMotion = matchMedia('(prefers-reduced-motion: reduce)')
  private collected = 0
  private ribbons: { icon: Phaser.GameObjects.Graphics; low: boolean }[] = []
  private ribbonCount = document.getElementById('park-ribbons')!

  constructor(attempt: ParkAttempt, display: Display, private readonly bowImage: string,
    private readonly portrait: HTMLImageElement) {
    super('park')
    this.attempt = attempt
    this.display = display
  }

  preload() {
    this.load.image('bow', this.bowImage)
    this.load.image('bubu', new URL('../assets/bubu.png', import.meta.url).href)
    this.load.image('dudu', new URL('../assets/dudu.png', import.meta.url).href)
    this.load.image('park-view', new URL('../assets/park-panorama.jpg', import.meta.url).href)
  }

  create() {
    if (this.closed) return
    this.paintPark()
    const runner = this.physics.add.sprite(park.gateX, park.groundY, 'bubu').setOrigin(0.5, 1).setScale(.25)
    // Arcade body dimensions are in source pixels. Keep the runner's world-space footprint.
    runner.setSize(park.bodyWidth * 4, 128).setOffset(28, 24)
    runner.setVisible(false)
    this.runner = runner
    this.paintRibbons()
    this.ribbonsInWind = this.add.graphics().setDepth(3)
    this.ribbonCount.textContent = 'Ленты Дуду · 0'
    for (const [left, right] of banks) {
      const bank = this.add.zone(left, park.groundY, right - left, park.height - park.groundY).setOrigin(0)
      this.physics.add.existing(bank, true)
      this.physics.add.collider(runner, bank)
    }
    for (let x = upperPath.start; x < upperPath.end; x += 46) {
      const path = this.add.zone(x, upperPath.y, 40, 8).setOrigin(0)
      this.physics.add.existing(path, true)
      const pathBody = path.body as Phaser.Physics.Arcade.StaticBody
      pathBody.checkCollision.down = pathBody.checkCollision.left = pathBody.checkCollision.right = false
      this.physics.add.collider(runner, path)
    }
    this.cameras.main.setBounds(0, 0, worldWidth, park.height)
    runner.setVelocityX(park.speed)
    if (this.attempt.paused) this.physics.pause()
    this.physics.world.on('worldstep', this.step, this)
    this.update(performance.now())

    const canvas = this.game.canvas
    const options = { signal: this.listeners.signal }
    const enableSound = () => {
      if (!this.bell && typeof AudioContext === 'function') this.bell = new AudioContext()
      if (this.bell?.state === 'suspended') void this.bell.resume().catch(() => {})
    }
    const jump = (pointerId: number, time: number) => {
      enableSound()
      this.update(time)
      if (this.finished || this.attempt.paused) return
      const body = runner.body!
      const assisted = this.attempt.helpArmed
      const velocity = this.attempt.press(pointerId, time, body.blocked.down && body.velocity.y >= 0)
      if (velocity !== undefined) {
        if (assisted) {
          if (this.attempt.checkpoint === scooterCrossing.bench) this.riderYielding = true
          else this.extendLanding(body.center.x)
          this.display()
        }
        this.duckUntil = 0
        runner.setVelocityY(velocity)
      }
    }
    const duck = () => {
      enableSound()
      this.update(performance.now())
      if (!this.finished && !this.attempt.paused && runner.body!.blocked.down) this.duckUntil = this.chaseTime + .88
    }
    document.getElementById('park-duck')!.addEventListener('click', duck, options)
    window.addEventListener('keydown', event => {
      if (this.attempt.paused || this.finished || !['ArrowDown', 'ArrowUp'].includes(event.key)) return
      event.preventDefault()
      if (event.repeat) return
      if (event.key === 'ArrowDown') duck()
      else jump(-1, event.timeStamp)
    }, options)
    window.addEventListener('keyup', event => {
      if (event.key === 'ArrowUp') {
        this.update(event.timeStamp)
        this.attempt.release(-1, event.timeStamp)
      }
    }, options)
    canvas.addEventListener('pointerdown', event => {
      if (event.isPrimary && event.button === 0) jump(event.pointerId, event.timeStamp)
    }, options)
    const release = (event: PointerEvent) => {
      this.update(event.timeStamp)
      this.attempt.release(event.pointerId, event.timeStamp)
    }
    for (const type of ['pointerup', 'pointercancel', 'pointerleave', 'lostpointercapture'] as const) {
      canvas.addEventListener(type, release, options)
    }
    // Touch browsers implicitly capture the pointer, suppressing pointerleave.
    canvas.addEventListener('pointermove', event => {
      if (event.pointerType === 'mouse' && (event.buttons & 1) === 0) {
        release(event)
        return
      }
      const box = canvas.getBoundingClientRect()
      if (event.clientX < box.left || event.clientX >= box.right || event.clientY < box.top || event.clientY >= box.bottom) release(event)
    }, options)
  }

  update(time: number) {
    if (this.runner) this.attempt.advanceTo(time, () => this.physics.world.singleStep())
  }

  private step(seconds: number) {
    const runner = this.runner!
    const body = runner.body!
    runner.setVelocityY(this.attempt.velocityAfterStep(body.velocity.y, seconds))
    const x = body.center.x
    this.cameras.main.scrollX = Phaser.Math.Clamp(x - 118, 0, worldWidth - park.width)
    this.landscape.tilePositionX = this.cameras.main.scrollX * .32
    this.chaseTime += seconds
    const t = this.chaseTime
    const ducking = body.blocked.down && t < this.duckUntil
    this.portrait.hidden = false
    this.portrait.style.left = (x - this.cameras.main.scrollX) / park.width * 100 + '%'
    this.portrait.style.top = body.bottom / park.height * 100 + '%'
    this.portrait.classList.toggle('ducking', ducking)
    this.portrait.classList.toggle('running', body.blocked.down && !ducking)
    for (const ribbon of this.ribbons) {
      const { icon, low } = ribbon
      if (!icon.visible || Math.abs(x - icon.x) > 16) continue
      if (low ? !ducking : body.blocked.down || icon.y < body.top - 10 || icon.y > body.bottom + 6) continue
      icon.setVisible(false)
      this.collected++
      if (this.collected % 3 === 0) {
        this.sprintUntil = t + 1.6
        this.ringBell([660, 880, 1109])
      }
    }
    const sprint = t < this.sprintUntil && clearRun(x - 24, x + 70)
    const wind = this.ribbonsInWind.clear()
    if (sprint) {
      const headY = body.bottom - (ducking ? 21 : 41)
      const flutter = this.reducedMotion.matches ? 0 : Math.sin(t * 18) * 3
      for (const offset of [0, 4]) {
        wind.lineStyle(2.5, offset ? 0xce657c : 0xf195aa)
        wind.beginPath().moveTo(x + 5, headY + offset).lineTo(x - 8, headY - 3 + offset)
          .lineTo(x - 18 - offset, headY + flutter + offset).lineTo(x - 26, headY - 1 + offset).strokePath()
      }
    }
    const label = 'Ленты Дуду · ' + this.collected + (sprint ? ' · Ускорение!' : '')
    if (this.ribbonCount.textContent !== label) this.ribbonCount.textContent = label
    if (!this.finished && x < park.finishX) runner.setVelocityX(park.speed * (sprint ? 1.32 : 1))
    const riderX = 2300 - Phaser.Math.Clamp(x - 2050, -230, 520) * .32
    this.rider.setPosition(riderX, park.groundY - (this.riderYielding ? 21 : 0))
    if (x > scooterCrossing.start - 130 && x < scooterCrossing.start && !this.bellRang) {
      this.bellRang = true
      this.ringBell()
    }
    this.birds.setPosition(this.cameras.main.scrollX + 350 - (t * 49) % 560, 52 + Math.sin(t * 2) * 6)
    this.birds.scaleY = .85 + Math.sin(t * 8) * .2
    if (this.escapeLead || x >= park.finishX - 700) this.escapeLead = Math.min(park.width * 2, this.escapeLead + seconds * 380)
    this.leadGained = Phaser.Math.Clamp(this.leadGained + seconds * (sprint && !this.escapeLead ? 32 : -20), 0, 40)
    const duduX = x + 234 - this.leadGained + Math.sin(t * .8) * 18 + this.escapeLead
    this.dudu.setVisible(this.escapeLead < park.width)
    this.balloons.setVisible(this.dudu.visible)
    const water = gaps.find(gap => duduX >= gap.start - 10 && duduX <= gap.end + 10)
    const hop = water ? 28 * Math.sin(Math.PI * (duduX - water.start + 10) / (water.end - water.start + 20)) : 0
    this.magician.setVisible(this.dudu.visible).setPosition(duduX, park.groundY - hop)
    this.dudu.setPosition(duduX + 8, this.magician.y - 36)
    this.balloons.setPosition(duduX + 33 + Math.sin(t * 1.8) * 8, this.dudu.y - 42 + Math.sin(t * 2.2) * 5)
    const hitScooter = !this.riderYielding && Math.abs(x - riderX) < 15 && body.bottom > park.groundY - 27
    if (x > scooterCrossing.end) this.riderYielding = false
    const checkpoint = this.attempt.checkpoint
    this.attempt.passBench(x)
    const clearedGap = body.blocked.down && this.attempt.clearPassedGap(x)
    if (clearedGap || checkpoint !== this.attempt.checkpoint) this.display()
    if (this.photo && body.right >= upperPath.photoX - 9 && body.left <= upperPath.photoX + 9
      && body.top <= upperPath.y - 8 && body.bottom >= upperPath.y - 36) {
      this.photo.destroy()
      this.photo = undefined
      this.attempt.collectPhoto()
      this.display()
    }
    if (this.extension && body.blocked.down && (body.right < this.extension.x || body.left >= this.extension.x + this.extension.width)) this.clearExtension()
    if (body.top > park.height || hitScooter) {
      this.clearExtension()
      this.riderYielding = false
      this.bellRang = this.attempt.checkpoint > scooterCrossing.end
      this.leadGained = this.sprintUntil = this.duckUntil = 0
      runner.enableBody(true, this.attempt.fall(), park.groundY, true, false).setVelocityX(park.speed)
      this.display()
    } else if (!this.finished && x >= park.finishX) {
      runner.setVelocityX(0)
      if (!body.blocked.down) return
      this.finished = true
      this.bow?.setPosition(park.finishX + 17, park.groundY - 8)
      this.display(this.attempt.finish())
    }
  }

  private extendLanding(x: number) {
    const gap = gaps.find(item => item.end > x)
    if (!gap) return
    this.clearExtension()
    const width = parkHelp.landingExtension
    this.extension = this.add.rectangle(gap.end - width, park.groundY, width, park.height - park.groundY, 0xac925f).setOrigin(0)
    this.physics.add.existing(this.extension, true)
    this.extensionCollider = this.physics.add.collider(this.runner!, this.extension)
  }

  private clearExtension() {
    this.extensionCollider?.destroy()
    this.extensionCollider = undefined
    this.extension?.destroy()
    this.extension = undefined
  }

  private ringBell(notes = [1318, 1318]) {
    const audio = this.bell
    if (audio?.state !== 'running') return
    for (const [index, frequency] of notes.entries()) {
      const tone = audio.createOscillator(), volume = audio.createGain()
      const start = audio.currentTime + index * .13
      tone.frequency.value = frequency
      volume.gain.setValueAtTime(.045, start)
      volume.gain.exponentialRampToValueAtTime(.001, start + .22)
      tone.connect(volume).connect(audio.destination)
      tone.onended = () => { tone.disconnect(); volume.disconnect() }
      tone.start(start)
      tone.stop(start + .22)
    }
  }

  setPaused(paused: boolean) {
    if (!this.runner) return
    if (paused) this.physics.pause()
    else this.physics.resume()
  }

  close() {
    this.closed = true
    this.listeners.abort()
    if (this.bell) void this.bell.close().catch(() => {})
    if (this.runner) {
      this.physics.pause()
      this.physics.world.off('worldstep', this.step, this)
    }
  }

  private paintRibbons() {
    const posts = this.add.graphics()
    for (const { x, low, heights } of ribbonTrails) {
      if (low) {
        const top = park.groundY - 43
        posts.lineStyle(3, 0x855839).lineBetween(x - 18, top - 4, x - 18, park.groundY)
          .lineBetween(x + 72, top - 4, x + 72, park.groundY)
        posts.lineStyle(2, 0x68554b).lineBetween(x - 18, top, x + 72, top)
        for (let i = 0; i < 7; i++) {
          const flag = x - 16 + i * 13
          posts.fillStyle(i % 2 ? 0xf4c871 : 0xe59f95).fillTriangle(flag, top, flag + 10, top, flag + 5, top + 8)
        }
      }
      for (const [i, height] of heights.entries()) {
        const icon = this.add.graphics().setPosition(x + i * 25, park.groundY - height)
        icon.fillStyle(0xffebcc, .85).fillCircle(0, 0, 8)
        icon.fillStyle(0xac4762).fillTriangle(-7, -4, 0, -1, -6, 5).fillTriangle(7, -5, 0, -1, 6, 4)
        icon.lineStyle(2, 0xd8677c).lineBetween(0, 0, -3, 7).lineBetween(0, 0, 3, 6)
        icon.fillStyle(0xfbc973).fillCircle(0, 0, 2)
        this.ribbons.push({ icon, low })
      }
    }
  }

  private paintPark() {
    this.landscape = this.add.tileSprite(0, 0, park.width, park.height, 'park-view').setOrigin(0).setTileScale(.8, .79).setScrollFactor(0)
    const g = this.add.graphics()
    const water = (left: number, right: number) => {
      g.fillStyle(0x74bcb8).fillRect(left, park.groundY + 4, right - left, park.height - park.groundY)
      for (let x = left + 4, i = 0; x < right - 8; x += 16, i++) {
        const y = park.groundY + 13 + (i * 17) % 46
        g.lineStyle(2, i % 2 ? 0xafdcd1 : 0x559e9e).lineBetween(x, y, Math.min(x + 11, right), y)
      }
    }
    water(0, worldWidth)
    for (const [a, b] of banks) {
      g.fillStyle(0xbd9978).fillRect(a, park.groundY, b - a, park.height - park.groundY)
      g.fillStyle(0xf2d4a3).fillRect(a, park.groundY, b - a, 13)
      g.fillStyle(0x80994e).fillRect(a, park.groundY - 2, b - a, 5)
      for (let x = a + 8, i = 0; x < b - 3; x += 20, i++) {
        const y = park.groundY + 23 + (i * 19) % 40
        g.fillStyle(i % 2 ? 0xd8b990 : 0xa98b71).fillEllipse(x, y, 7, 3)
        if (i % 4 === 0) {
          g.lineStyle(2, 0x738747).lineBetween(x, park.groundY, x - 2, park.groundY - 9)
          g.fillStyle(i % 3 ? 0xffedaa : 0xfbb1a9).fillCircle(x - 2, park.groundY - 10, 3)
        }
      }
    }
    // A continuous lower bridge crosses the river. The stepping stones above it lead to the photo.
    const left = upperPath.start - 34, right = upperPath.end + 21
    g.fillStyle(0x78b7ac).fillRect(left, park.groundY - 3, right - left, park.height - park.groundY + 3)
    water(left, right)
    const bridge = (start: number, end: number) => {
      g.fillStyle(0x875c45).fillRect(start, park.groundY - 1, end - start, 8)
      for (let x = start; x < end; x += 16) {
        g.fillStyle(0xd2a574).fillRect(x, park.groundY - 2, Math.min(14, end - x), 5)
        if ((x - start) % 48 === 0) g.fillStyle(0x805940).fillRect(x, park.groundY - 16, 4, 41)
      }
      g.lineStyle(2, 0xb28461).lineBetween(start, park.groundY - 12, end, park.groundY - 12)
    }
    bridge(left, right)
    for (let x = upperPath.start; x < upperPath.end; x += 46) {
      g.fillStyle(0x74877d).fillEllipse(x + 20, upperPath.y + 20, 44, 46)
      g.fillStyle(0xaab7a0).fillEllipse(x + 20, upperPath.y + 5, 42, 13)
      g.fillStyle(0xc9d193).fillEllipse(x + 17, upperPath.y + 2, 26, 5)
    }
    for (const x of benches) {
      g.fillStyle(0x795740).fillRoundedRect(x - 24, 184, 48, 10, 3).fillRect(x - 23, 198, 46, 5)
      g.fillRect(x - 18, 192, 4, 20).fillRect(x + 14, 192, 4, 20)
      g.lineStyle(1, 0xd4ac7f).lineBetween(x - 20, 188, x + 20, 188)
    }
    this.photo = this.add.text(upperPath.photoX, upperPath.y - 18, '📷', { fontSize: '18px', backgroundColor: '#fff3dd' }).setOrigin(.5)
    bridge(park.finishX - 90, park.finishX + 110)
    this.textures.addCanvas('magician', drawMagician())
    const startX = park.gateX + 234
    this.magician = this.add.image(startX, park.groundY, 'magician').setDisplaySize(87,79).setOrigin(.5,1)
    this.dudu = this.add.image(startX + 8, park.groundY - 36, 'dudu').setDisplaySize(21,24).setOrigin(.5, 1)
    this.balloons = this.add.graphics().setPosition(startX + 33, park.groundY - 78)
    for (const [x, y, color] of [[-8, -9, 0xd66c74], [7, -12, 0xefbd63], [0, 0, 0x84b6ac]]) {
      this.balloons.lineStyle(1, 0x866e5d).lineBetween(x - 5, 23, x, y + 7)
      this.balloons.fillStyle(color).fillEllipse(x, y, 14, 18).fillTriangle(x, y + 7, x - 2, y + 11, x + 2, y + 11)
      this.balloons.fillStyle(0xfff5da, .8).fillEllipse(x - 3, y - 4, 2, 4)
    }
    this.bow = this.add.image(park.finishX + 22, park.groundY - 32, 'bow').setDisplaySize(30, 30).setOrigin(.5, 1)
    g.lineStyle(5, 0x745e49).strokeRoundedRect(12, 146, 55, 86, 16)
    g.fillStyle(0xf5e1be).fillRoundedRect(9, 145, 61, 21, 6)
    this.add.text(39, 155, 'ПАРК', { fontFamily: 'Georgia', fontSize: '14px', color: '#603f36' }).setOrigin(.5)
    this.rider = this.add.graphics()
    const r = this.rider
    r.fillStyle(0x4b4847).fillCircle(-13, -4, 4).fillCircle(12, -4, 4)
    r.lineStyle(3, 0x4f8c89).lineBetween(-13, -6, 12, -6).lineBetween(-13, -6, -16, -23).lineBetween(-19, -23, -11, -23)
    r.fillStyle(0xaa7955).fillEllipse(1, -17, 17, 16).fillCircle(0, -30, 12).fillCircle(-9, -38, 4).fillCircle(8, -38, 4)
    r.fillStyle(0x568e83).fillEllipse(0, -37, 21, 9).fillRect(-15, -36, 15, 3).fillRoundedRect(-6, -24, 16, 10, 4)
    r.fillStyle(0x392c28).fillCircle(-7, -30, 1.4).fillCircle(-10, -26, 1.6)
    r.lineStyle(3, 0xab7c55).lineBetween(-3, -22, -13, -23)
    this.birds = this.add.graphics()
    for (const [x, y] of [[0, 0], [25, -8], [43, 4]]) {
      this.birds.lineStyle(2, 0x5a675a).lineBetween(x - 6, y - 3, x, y).lineBetween(x, y, x + 5, y - 4)
    }
  }
}

export function mountPark(parent: HTMLElement, attempt: ParkAttempt, showPause: (paused: boolean) => void, display: Display, bowImage: string) {
  const portrait = new Image()
  portrait.src = new URL('../assets/bubu-park.png', import.meta.url).href
  portrait.className = 'park-runner'
  portrait.alt = ''
  portrait.hidden = true
  const scene = new ParkScene(attempt, display, bowImage, portrait)
  const mount = document.createElement('div')
  parent.append(mount, portrait)
  const game = new Phaser.Game({
    type: Phaser.CANVAS, parent: mount, width: park.width, height: park.height,
    scene, backgroundColor: '#dcead3', banner: false, audio: { noAudio: true },
    input: { mouse: false, touch: false, keyboard: false }, autoFocus: false,
    physics: { default: 'arcade', arcade: { gravity: { x: 0, y: park.gravity }, fps: park.fps, fixedStep: true, customUpdate: true } },
  })
  const listeners = new AbortController()
  function pause() {
    attempt.pause(performance.now())
    scene.setPaused(true)
    showPause(true)
  }
  window.addEventListener('blur', pause, { signal: listeners.signal })
  document.addEventListener('visibilitychange', () => { if (document.hidden) pause() }, { signal: listeners.signal })
  if (document.hidden) pause()
  return {
    resume() {
      if (document.hidden) return
      attempt.resume()
      scene.setPaused(attempt.paused)
      showPause(false)
    },
    help() {
      attempt.openHelp(performance.now())
      scene.setPaused(attempt.paused)
      display()
    },
    chooseHelp(accept: boolean) {
      attempt.chooseHelp(accept)
      scene.setPaused(attempt.paused)
      display()
    },
    close() { listeners.abort(); scene.close(); game.destroy(true); mount.remove(); portrait.remove() },
  }
}
