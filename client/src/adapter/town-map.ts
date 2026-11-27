import { finishMotion } from './motion.ts'
import { mountLocationRoom } from './location-room.ts'

const stops = ['kitchen', 'cafe', 'photo', 'kiosk', 'park', 'workshop'] as const
type Stop = typeof stops[number]
type Point = [number, number]
const sideStops = { baking: 'kitchen', capsules: 'photo', cinema: 'kiosk', post: 'workshop' } as const
type Side = keyof typeof sideStops
type Place = Stop | Side
const anchor = (place: Place): Stop => place in sideStops ? sideStops[place as Side] : place as Stop

// Foot positions on the painted trail, measured as percentages of the board.
const door: Record<Place, Point> = {
  kitchen: [30, 94], cafe: [48, 79], photo: [27, 64],
  kiosk: [43, 48], park: [26, 32], workshop: [42, 16],
  baking: [80, 94], capsules: [78, 69], cinema: [82, 47], post: [81, 20],
}
const bends: Point[][] = [
  [[45, 92], [52, 86]], [[33, 77], [21, 71]],
  [[40, 61], [49, 54]], [[30, 46], [19, 39]], [[40, 30], [49, 23]],
]
const fork: Record<Side, Point[]> = {
  baking: [[45, 92], [60, 96]], capsules: [[33, 77], [62, 74]],
  cinema: [[49, 54], [65, 53]], post: [[49, 23], [66, 25]],
}
const nextAction: Record<Stop, [string, string]> = {
  kitchen: ['enter-kitchen', 'Осмотреть стол дома'], cafe: ['personal-cafe', 'Спросить кондитера'],
  photo: ['enter-photo', 'Собрать снимок'], kiosk: ['enter-kiosk', 'Войти в музыкальный киоск'],
  park: ['personal-park', 'Догнать самокат'], workshop: ['enter-workshop', 'К двери мастерской'],
}
const lines: Record<Place, string> = {
  kitchen: 'На столе две чашки, а стул Дуду пуст. Поможешь мне поискать под блюдцем?',
  cafe: 'На обрывке фиолетовая звезда. У Дуду другой почерк! Может, кондитер видел, кто шёл за ним?',
  photo: 'В ящике была квитанция фотобудки. Проверим последний снимок!',
  kiosk: 'На снимке за рукавом со звездой видна музыкальная лавка. Туда!',
  park: 'Фокусник увозит Дуду! Скорее за самокатом!',
  workshop: 'Мы потеряли самокат за мостом, зато собрали обрывки. На моём верстаке разберём шифр.',
  baking: 'Формочка осталась у печки! Обведём сердечко глазурью — и в кармане будет ещё одна печенька.',
  capsules: 'Дуду спрятал в капсулах наши фотографии. За печеньку автомат откроется, а клешнёй мы сами выберем снимок!',
  cinema: 'Слышишь, щёлкает проектор? Здесь Дуду оставил фильм. Покрутим ручку и заберём билет на память.',
  post: 'На письме знакомая лапа! Заглянем на почту и сотрём серебристый слой. Интересно, куда он нас зовёт?',
}
const invitations: Record<Side, [string, string]> = {
  baking: ['В пекарню', 'Пахнет ванилью! Заглянем в пекарню? Украсим печеньку, а потом обменяем её на вход в один из домиков. Это просто для нас с тобой. К кондитеру успеем!'],
  capsules: ['К фотокапсулам', 'Смотри, автомат с нашими фотографиями! Можно выбрать капсулу на память или сразу пойти искать снимки Дуду.'],
  cinema: ['В кинотеатр', 'Слышишь стрекот проектора? Здесь можно посмотреть наш фильм. Устроим маленький киносеанс или пойдём дальше за песней?'],
  post: ['На почту', 'На почте нас ждёт письмо с сюрпризом. Забежим за ним или сразу ко мне в мастерскую?'],
}
const sides = Object.keys(fork) as Side[]
const road: Point[] = [door.kitchen, ...bends.flatMap((bend, i) => [...bend, door[stops[i + 1]]])]
function roadIndex(point: Point) { return road.findIndex(([x,y]) => x === point[0] && y === point[1]) }
const entrances: Record<string, Place> = {
  'enter-kitchen': 'kitchen', 'personal-cafe': 'cafe', enter: 'cafe', 'enter-photo': 'photo',
  'enter-kiosk': 'kiosk', 'personal-park': 'park', 'enter-park': 'park', 'enter-workshop': 'workshop',
  'enter-baking': 'baking', 'enter-capsules': 'capsules', 'enter-cinema': 'cinema', 'enter-post': 'post',
  'kitchen-memory': 'kitchen', 'read-cafe-card': 'cafe', 'read-photo-card': 'photo',
  'read-kiosk-card': 'kiosk', 'read-park-card': 'park', 'read-workshop-card': 'workshop',
}

function paintMap(ctx: CanvasRenderingContext2D, branches: Side[]) {
  const { width, height } = ctx.canvas
  function path(points: Point[], color: string, weight: number) {
    ctx.beginPath()
    for (const [i, [x, y]] of points.entries()) {
      if (i === 0) ctx.moveTo(x * width / 100, y * height / 100)
      else ctx.lineTo(x * width / 100, y * height / 100)
    }
    ctx.strokeStyle = color
    ctx.lineWidth = weight
    ctx.stroke()
  }
  ctx.lineJoin = ctx.lineCap = 'round'
  ctx.fillStyle = '#eee9cd'
  ctx.fillRect(0, 0, width, height)
  // The brook, groves and fields frame the roads on the printed map.
  const brook: Point[] = [[-2, 5], [11, 11], [14, 18], [8, 25], [6, 34], [-3, 39]]
  path(brook, '#b0c9b9', 27)
  path(brook, '#cde1d4', 15)
  for (const [x, y] of [[10, 57], [13, 88], [65, 35], [88, 78], [76, 6], [90, 59], [9, 12]]) {
    for (const [dx, dy, r] of [[0, 0, 13], [3, 1, 10], [-2, 1, 9]]) {
      const cx = (x + dx) * width / 100, cy = (y + dy) * height / 100
      ctx.fillStyle = '#d0d6ac'
      ctx.beginPath()
      ctx.ellipse(cx, cy, r, r * 1.4, -.18, 0, Math.PI * 2)
      ctx.fill()
      path([[x + dx, y + dy], [x + dx, y + dy + 1.9]], '#a4ad84', 2)
    }
  }
  const trail: Point[] = [door.kitchen]
  bends.forEach((bend, i) => trail.push(...bend, door[stops[i + 1]]))
  for (const side of branches) {
    const branch = [...fork[side], door[side]]
    path(branch, '#67876a', 10)
    path(branch, '#bad0a4', 5)
  }
  path(trail, '#aa714e', 19)
  path(trail, '#ecc28a', 13)
  for (const side of branches) {
    const [x, y] = fork[side][0]
    ctx.fillStyle = '#fff4cd'
    ctx.strokeStyle = '#886146'
    ctx.lineWidth = 3
    ctx.beginPath()
    ctx.arc(x * width / 100, y * height / 100, 9, 0, Math.PI * 2)
    ctx.fill()
    ctx.stroke()
  }
}

export function mountTownMap() {
  const room = mountLocationRoom()
  const field = document.getElementById('field')!
  const walker = document.getElementById('town-walker')!
  const message = document.getElementById('town-line')!
  const action = document.getElementById('trail-action')!
  const choice = document.getElementById('fork-choice')!
  const turn = document.getElementById('fork-turn') as HTMLButtonElement
  const proceed = document.getElementById('fork-continue')!
  let decision: ((turnOff: boolean) => void) | undefined
  turn.addEventListener('click', () => decision?.(true))
  proceed.addEventListener('click', () => decision?.(false))
  let bakeryClaimed = false
  let nextStop: Stop | undefined
  action.addEventListener('click', () => {
    if (nextStop) document.getElementById(nextAction[nextStop][0])?.click()
  })
  function positionMarker(marker: HTMLElement, name: string) {
    const point = door[name as Place]
    marker.style.left = point[0] + '%'
    marker.style.top = point[1] + '%'
  }
  for (const name of [...stops, 'baking']) positionMarker(document.getElementById(name + '-cell')!, name)
  const canvas = document.getElementById('trail-roads') as HTMLCanvasElement
  const ctx = canvas.getContext?.('2d')
  if (ctx) paintMap(ctx, [])
  let position = door.kitchen
  let trailLine = message.textContent
  let lastProgress = ''
  let walking = false
  const visited = new Set<Place>()
  function place(point: Point) {
    position = point
    walker.style.left = point[0] + '%'
    walker.style.top = point[1] + '%'
  }
  place(door.kitchen)
  const town = {
    positionMarker,
    yard(onDoor: () => void) { room.show('yard', 'arrive-home', onDoor) },
    update(current: string, next?: Stop, baked = false) {
      bakeryClaimed = baked
      const key = current + '/' + next
      if (key === lastProgress) return
      lastProgress = key
      if (ctx) paintMap(ctx, next === 'kitchen' ? ['capsules', 'cinema', 'post'] : ['baking', 'capsules', 'cinema', 'post'])
      nextStop = next
      action.hidden = !next
      if (next) action.textContent = nextAction[next][1]
      place(door[stops.find(stop => stop === current) ?? 'kitchen'])
      trailLine = next ? lines[next] : 'Координаты сложились! Конверт с адресом лежит в мастерской. А за сувенирами можно вернуться в любой момент.'
      message.textContent = trailLine
    },
    returnTo(cellId: string) {
      const stop = stops.find(s => cellId === s + '-cell')
      const side = sides.find(s => door[s] === position && sideStops[s] === stop)
      if (stop) place(side ? fork[side][0] : door[stop])
      message.textContent = trailLine
    },
    async enter(id: string, activate: () => void, known = false) {
      const destination = entrances[id]
      if (!destination) return activate()
      if (decision || walking || field.hidden || document.getElementById(id)!.hidden) return
      const originSide = sides.find(s => door[s] === position)
      const destSide = sides.find(s => s === destination)
      const from = roadIndex(originSide ? fork[originSide][0] : position)
      const to = roadIndex(destSide ? fork[destSide][0] : door[destination])
      const points = [position]
      if (originSide) points.push(...fork[originSide].slice().reverse())
      points.push(...(from < to ? road.slice(from + 1, to + 1) : road.slice(to, from).reverse()))
      if (destSide) points.push(...fork[destSide].slice(1), door[destination])
      const crossing = destination === nextStop && sides.find(s => {
        const index = roadIndex(fork[s][0])
        return index > from && index <= to && !document.getElementById(s + '-cell')!.hidden
      })
      if (crossing) points.splice(points.findIndex(p => roadIndex(p) === roadIndex(fork[crossing][0])) + 1)
      if (crossing || !known && !visited.has(destination)) {
        message.textContent = lines[destination]
        if (points.length > 1 && walker.animate && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
          walking = field.inert = true
          walker.classList.add('walking')
          try {
            const duration = Math.min(2400, 1050 + points.length * 110)
            await finishMotion(walker.animate(points.map(([x, y]) => ({ left: x + '%', top: y + '%' })), {
              duration, easing: 'ease-in-out',
            }), duration)
          } finally {
            walking = field.inert = false
            walker.classList.remove('walking')
          }
        }
      }
      if (crossing) {
        place(fork[crossing][0])
        const sideButton = document.getElementById('enter-' + crossing)!
        const unavailable = document.getElementById(crossing + '-cell')!.classList.contains('unavailable')
        const invitation = crossing === 'baking' && bakeryClaimed
          ? 'Мы уже забрали печеньку в пекарне. Хочешь ещё раз порисовать глазурью или сразу к кондитеру?' : invitations[crossing][1]
        document.getElementById('fork-line')!.textContent = invitation +
          (unavailable ? ' Для первого входа нужна печенька.' : '')
        turn.textContent = invitations[crossing][0] + (sideButton.textContent?.includes('1 🍪') ? ' · 1 🍪' : '')
        turn.disabled = unavailable
        proceed.textContent = nextAction[nextStop!][1]
        choice.style.top = position[1] + '%'
        choice.setAttribute('data-above', String(position[1] > 50))
        choice.hidden = false
        const controls = field.querySelectorAll<HTMLElement>('.route, header, aside.town-dialogue, footer')
        controls.forEach(control => { control.inert = true })
        proceed.focus()
        decision = turnOff => {
          decision = undefined
          controls.forEach(control => { control.inert = false })
          choice.hidden = true
          if (turnOff) sideButton.click()
          else void town.enter(id, activate, known)
        }
        return
      }
      visited.add(destination)
      place(door[destination])
      if (!field.hidden) room.show(destination, id, activate, () => {
        place(destSide ? fork[destSide][0] : door[anchor(destination)])
        message.textContent = trailLine
      })
    },
  }
  return town
}
