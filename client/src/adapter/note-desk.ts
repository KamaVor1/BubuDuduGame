import { cipher, deskWidth, deskHeight, pieceWidth, pieceHeight, TornLetter } from '../domain/letter.ts'

export function layOutNote(desk: HTMLElement, signal: AbortSignal, read: () => void, latitude: string, longitude: string) {
  const letter = new TornLetter(), code = cipher(latitude, longitude)
  const board = desk.querySelector<HTMLElement>('.letter-board')!
  const fit = desk.querySelector<HTMLElement>('#note-fit')!
  const flip = desk.querySelector<HTMLButtonElement>('#read-assembled-note')!
  const form = desk.querySelector<HTMLFormElement>('.cipher-form')!
  const face = desk.querySelector<HTMLElement>('.cipher-face')!
  const guide = desk.querySelector<HTMLElement>('.desk-guide')!
  const entries = ['Фокус', 'ещё', 'не', 'окончен.', 'За', 'Дуду', 'приходите', 'сюда.']
  const buttons = entries.map((word,i) => {
    const b = document.createElement('button')
    b.type = 'button'
    const ink = document.createElement('span')
    ink.textContent = word
    b.append(ink)
    b.dataset.piece = String(i)
    b.setAttribute('aria-label', 'Обрывок «' + word + '», двигай стрелками')
    // Opposite edges of neighbours share the same jagged profile.
    const col = i % 4, row = i >> 2
    b.style.setProperty('--ink-x', (4 - col*92) + '%')
    b.style.setProperty('--ink-y', (5 - row*90) + '%')
    b.style.backgroundPosition = col / 3 * 100 + '% ' + row * 100 + '%'
    const left = col ? 4 + (col % 2 ? 3 : -3) : 4
    const right = col < 3 ? 96 + ((col + 1) % 2 ? 3 : -3) : 96
    const upper = row ? 5 + (col % 2 ? 4 : -4) : 5
    const lower = !row ? 95 + (col % 2 ? 4 : -4) : 95
    b.style.clipPath = 'polygon(4% 5%,38% '+upper+'%,66% 5%,96% 5%,'+right+'% 40%,96% 67%,96% 95%,66% 95%,38% '+lower+'%,4% 95%,4% 67%,'+left+'% 40%)'
    return b
  })
  const options = { signal }
  let layer = 1, active: { id: number; pointer: number; x: number; y: number } | undefined
  function draw() {
    letter.pieces.forEach((p,i) => {
      buttons[i].style.left = p.x / deskWidth * 100 + '%'
      buttons[i].style.top = p.y / deskHeight * 100 + '%'
    })
  }
  function drop(i: number) {
    if (!letter.join(i)) return
    fit.textContent = letter.complete ? 'Звезда сложилась. На листе адрес, но две цифры заменены буквами.' : 'Края совпали! Теперь эти кусочки можно двигать вместе.'
    draw()
    if (letter.complete) {
      face.hidden = flip.hidden = false
      flip.focus()
    }
  }
  board.replaceChildren(...buttons)
  board.hidden = guide.hidden = false
  face.hidden = flip.hidden = form.hidden = true
  fit.textContent = ''
  face.textContent = code.latitude + '  /  ' + code.longitude
  form.reset()
  form.querySelector<HTMLElement>('.equations')!.textContent =
    '3(x + 2) − 2(y − 1) = ' + code.first + '\n(x + 3y) / 2 + (2x − y) = ' + (code.second / 2).toLocaleString('ru-RU')
  let hints = 0
  for (const [i,b] of buttons.entries()) {
    b.addEventListener('pointerdown', event => {
      if (active || event.button !== 0) return
      active = { id:i, pointer:event.pointerId, x:event.clientX, y:event.clientY }
      layer++
      letter.pieces.forEach((p,j) => { if (p.group === letter.pieces[i].group) buttons[j].style.zIndex = String(layer) })
      b.setPointerCapture(event.pointerId)
    }, options)
    b.addEventListener('pointermove', event => {
      if (!active || active.id !== i || active.pointer !== event.pointerId) return
      const box = board.getBoundingClientRect()
      letter.move(i,(event.clientX-active.x)*deskWidth/box.width,(event.clientY-active.y)*deskHeight/box.height)
      active.x = event.clientX; active.y = event.clientY
      draw()
    }, options)
    b.addEventListener('pointerup', event => {
      if (active?.pointer === event.pointerId) { active = undefined; drop(i) }
    }, options)
    b.addEventListener('lostpointercapture', event => { if (active?.pointer === event.pointerId) active = undefined }, options)
    b.addEventListener('keydown', event => {
      const step = event.shiftKey ? 40 : 12
      const directions: Record<string, number[]> = { ArrowLeft:[-step,0], ArrowRight:[step,0], ArrowUp:[0,-step], ArrowDown:[0,step] }
      const d = directions[event.key]
      if (!d) return
      event.preventDefault()
      letter.move(i,d[0],d[1]); draw(); drop(i)
    }, options)
  }
  flip.addEventListener('click', () => {
    if (!letter.complete) return
    board.hidden = guide.hidden = flip.hidden = true
    form.hidden = false
    fit.textContent = 'Бубу: «Каждая буква заменяет одну цифру. Давай проверим обе строчки».'
    form.querySelector('input')!.focus()
  },options)
  form.querySelector('.cipher-hint')!.addEventListener('click', () => {
    const help = ['Умножь вторую строку целиком на два, чтобы убрать дробь.',
      'После раскрытия скобок получится 5x + y = ' + code.second + '.',
      'Вырази y = ' + code.second + ' − 5x и подставь в первую строку: 13x = ' + (code.first + 2*code.second - 8) + '.']
    fit.textContent = 'Бубу: ' + help[Math.min(hints++,help.length-1)]
  }, options)
  form.addEventListener('submit', event => {
    event.preventDefault()
    if (form.hidden || !letter.complete || !form.reportValidity()) return
    const values = new FormData(form)
    const [first, second] = code.check(Number(values.get('x')),Number(values.get('y')))
    if (first && second) read()
    else fit.textContent = 'Бубу: ' + (first ? 'Первая строка верна. Проверь вторую.' : second ? 'Вторая строка верна. Проверь первую.' : 'Пока ни одна строка не сходится. Попробуем подсказку?')
  }, options)
  draw()
  desk.querySelector('h1')!.focus()
}
