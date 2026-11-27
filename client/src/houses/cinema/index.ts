import { asset } from 'virtual:gift-kit-assets'
import { hasOpenedHouse, houseEntry, type House } from '../../adapter/houses.ts'
import type { JourneyProgress } from '../../adapter/journey.ts'
import { bindSceneButton } from '../../adapter/scene-button.ts'
import template from './scene.html?raw'
import './style.css'

declare const __GIFT_KIT__: { cinema: { title: string; caption: string; video: string } }
const film = __GIFT_KIT__.cinema
const hasTicket = (p: JourneyProgress) => p.souvenirs?.cinema === 'ticket'

function screening(controls: boolean) {
  const figure = document.createElement('figure')
  figure.className = 'cinema-film'
  const video = document.createElement('video')
  video.src = asset(film.video)
  video.playsInline = true
  video.muted = true
  video.controls = controls
  video.preload = 'none'
  video.setAttribute('aria-label', film.title)
  const caption = document.createElement('figcaption')
  caption.textContent = '«' + film.title + '». ' + film.caption
  figure.append(video, caption)
  return { figure, video }
}

export const house: House = {
  id: 'cinema', title: 'Кинотеатр', anchor: 'kiosk', template,
  mainPointOpen: p => !!p.photoTicket,
  mainPointHint: 'Сначала открой музыкальный киоск.',
  cookieHint: 'Для входа нужна одна печенька.',
  openLabel: 'Открыт',
  souvenir(p) {
    if (!hasTicket(p)) return
    const { figure, video } = screening(true)
    const status = document.createElement('span')
    status.setAttribute('role', 'status')
    figure.append(status)
    return {
      item: 'Кинобилет', label: 'Посмотреть фильм по кинобилету', render: () => figure,
      onOpen() {
        status.textContent = ''
        if (video.error) video.load()
        void video.play().catch(error => {
          if (error.name !== 'AbortError') status.textContent = 'Фильм не запустился. Закрой и снова открой кинобилет.'
        })
      },
    }
  },
  mount(section, journey, leave) {
    const button = (id: string) => section.querySelector<HTMLButtonElement>('#' + id)!
    const message = section.querySelector<HTMLElement>('#cinema-message')!
    const projector = section.querySelector<HTMLElement>('#cinema-projector')!
    const crank = button('cinema-crank'), buy = button('buy-cinema'), retry = button('cinema-retry'), exit = button('leave-cinema')
    const { figure, video } = screening(false)
    section.querySelector('#cinema-screen')!.append(figure)
    let ticket = false, failed = false, generation = 0
    let pending: ReturnType<typeof journey.houseAction> | undefined
    let accepted: ((p: JourneyProgress) => boolean) | undefined
    let drag: { id: number; x: number; y: number; excursion: number } | undefined

    const focusRing = section.querySelector<HTMLInputElement>('#film-focus')!
    const chart = section.querySelector<HTMLElement>('#focus-chart')!
    const stars = section.querySelector<HTMLElement>('#focus-stars')!
    function focusFilm() {
      const distance = Math.abs(focusRing.valueAsNumber - 4)
      stars.style.filter = 'blur(' + distance * 1.2 + 'px)'
      crank.disabled = !ticket && distance > 0
      message.textContent = distance ? 'Покрути фокус, пока звёзды на экране не станут чёткими.' : 'Резкость наведена! Теперь поверни ручку проектора.'
    }
    focusRing.oninput = focusFilm
    function save(type: string, fields: Record<string, string>, check: (p: JourneyProgress) => boolean) {
      accepted = check
      pending = journey.houseAction(type, { houseId: 'cinema', ...fields }, check)
      pending()
    }
    bindSceneButton(buy, () => save('openHouse', {}, p => hasOpenedHouse(p, house.id)))
    bindSceneButton(exit, leave)
    bindSceneButton(retry, () => pending?.())

    async function start() {
      if (crank.disabled || projector.hidden) return
      const visit = generation
      crank.disabled = true
      try {
        if (video.error) video.load()
        video.currentTime = 0
        await video.play()
      } catch {
        if (visit === generation) {
          message.textContent = 'Фильм не запустился. Поверни ручку ещё раз.'
          crank.disabled = false
        }
        return
      }
      if (visit !== generation) return
      if (!ticket) save('claimSouvenir', { choiceId: 'ticket' }, hasTicket)
      else crank.disabled = false
    }
    crank.onpointerdown = event => {
      if (!event.isPrimary || event.button !== 0) return
      drag = { id: event.pointerId, x: event.clientX, y: event.clientY, excursion: 0 }
      crank.setPointerCapture(event.pointerId)
    }
    crank.onpointermove = event => {
      if (!drag || drag.id !== event.pointerId) return
      const dx = event.clientX - drag.x, dy = event.clientY - drag.y
      drag.excursion = Math.max(drag.excursion, Math.hypot(dx, dy))
      crank.style.setProperty('--turn', (dx + dy) * 3 + 'deg')
    }
    crank.onpointerup = event => {
      if (!drag || drag.id !== event.pointerId) return
      const distance = Math.max(drag.excursion, Math.hypot(event.clientX - drag.x, event.clientY - drag.y))
      drag = undefined
      if (distance >= 12) void start()
    }
    crank.onlostpointercapture = crank.onpointercancel = () => { drag = undefined }
    crank.onclick = event => { if (event.detail === 0) void start() }

    function saving(error: boolean) {
      failed = error
      crank.disabled = true
      buy.hidden = true
      exit.hidden = !error
      retry.hidden = !error
      message.textContent = error ? 'Не удалось сохранить. Повтори попытку.' : 'Сохраняем…'
      if (error) retry.focus()
    }
    return {
      close() {
        generation++
        focusRing.value = '0'
        video.pause()
        drag = undefined
      },
      saving,
      show(p) {
        ticket = hasTicket(p)
        if (failed && accepted && !accepted(p)) return saving(true)
        failed = false
        accepted = pending = undefined
        crank.disabled = false
        const { open, blocked, canBuy } = houseEntry(house, p)
        projector.hidden = !open
        exit.hidden = false
        retry.hidden = true
        buy.hidden = !canBuy
        video.controls = ticket
        message.textContent = blocked ?? (ticket ? 'Кинобилет в рюкзаке. Можно посмотреть ещё раз.' :
          open ? 'Проведи по ручке проектора, чтобы запустить фильм.' : 'Один вход — все сеансы.')
        chart.hidden = ticket || !open
        if (!chart.hidden) focusFilm()
        section.querySelector<HTMLElement>('#cinema-title')!.focus()
      },
    }
  },
}
