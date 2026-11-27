type Point = { x: number; y: number }

const heart = [[50, 74], [24, 48], [26, 34], [38, 29], [50, 39], [62, 29], [74, 34], [76, 48], [50, 74], [49, 62], [38, 54], [36, 44], [43, 43], [50, 49], [57, 42], [64, 46], [60, 54], [50, 62]]
  .map(([x, y]) => ({ x, y }))
const points = (path: Point[]) => path.map(p => p.x + ',' + p.y).join(' ')
const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y)

export class IcingTrace {
  path: Point[] = [heart[0]]
  private checkpoint = 0
  private savedLength = 1
  private drawing = false

  get tip() { return heart[this.checkpoint] }
  get complete() { return this.checkpoint === heart.length - 1 }

  start(p: Point) {
    this.drawing = !this.complete && distance(p, this.tip) <= 6
    return this.drawing
  }

  move(p: Point) {
    if (!this.drawing || this.complete) return
    const from = this.tip, to = heart[this.checkpoint + 1]
    const dx = to.x - from.x, dy = to.y - from.y
    const t = Math.max(0, Math.min(1, ((p.x - from.x) * dx + (p.y - from.y) * dy) / (dx * dx + dy * dy)))
    if (distance(p, { x: from.x + t * dx, y: from.y + t * dy }) > 7) {
      this.stop()
      return
    }
    this.path.push(p)
    if (distance(p, to) <= 4) {
      this.checkpoint++
      this.path.push(to)
      this.savedLength = this.path.length
    }
  }

  stop() {
    this.drawing = false
    this.path.length = this.savedLength
  }
}

export function mountBaking(finish: () => void) {
  const cutter = document.querySelector<HTMLButtonElement>('#baking-cutter')!
  const cookie = document.querySelector<SVGSVGElement>('#baking-cookie')!
  const status = document.getElementById('baking-status')!
  const icing = cookie.querySelector('.baking-icing')!
  const tip = cookie.querySelector('.baking-tip')!
  const trace = new IcingTrace()
  const events = new AbortController()
  const options = { signal: events.signal }
  let pointer: number | undefined
  function draw() {
    icing.setAttribute('points', points(trace.path))
    tip.setAttribute('cx', String(trace.tip.x))
    tip.setAttribute('cy', String(trace.tip.y))
  }
  function position(e: PointerEvent) {
    const rect = cookie.getBoundingClientRect()
    return { x: (e.clientX - rect.left) * 100 / rect.width, y: (e.clientY - rect.top) * 100 / rect.height }
  }
  cutter.hidden = false
  cookie.setAttribute('hidden', '')
  status.textContent = 'Прижми формочку к тесту и отпусти.'
  cutter.addEventListener('click', () => {
    cutter.hidden = true
    cookie.removeAttribute('hidden')
    status.textContent = 'Начни со светлой точки и веди глазурь влево по большому сердцу, затем по маленькому внутри.'
  }, options)
  cookie.querySelector('.baking-guide')!.setAttribute('points', points(heart))
  const dots = heart.slice(0, -1).map(p => {
    const dot = document.createElementNS('http://www.w3.org/2000/svg', 'circle')
    dot.setAttribute('cx', String(p.x))
    dot.setAttribute('cy', String(p.y))
    dot.setAttribute('r', '2.3')
    return dot
  })
  cookie.querySelector('.baking-dots')!.replaceChildren(...dots)
  draw()
  cookie.addEventListener('pointerdown', e => {
    if (pointer !== undefined || e.button !== 0 || !trace.start(position(e))) return
    pointer = e.pointerId
    cookie.setPointerCapture(pointer)
  }, options)
  function move(e: PointerEvent) {
    if (e.pointerId !== pointer) return
    trace.move(position(e))
    draw()
    if (trace.complete) {
      pointer = undefined
      finish()
    }
  }
  function stop(e: PointerEvent) {
    if (e.pointerId !== pointer) return
    pointer = undefined
    trace.stop()
    draw()
  }
  cookie.addEventListener('pointermove', move, options)
  cookie.addEventListener('pointerup', e => { move(e); stop(e) }, options)
  cookie.addEventListener('pointercancel', stop, options)
  cookie.addEventListener('lostpointercapture', stop, options)
  cutter.focus()
  return { close() { events.abort() } }
}
