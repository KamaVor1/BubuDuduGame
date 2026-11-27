import { hasOpenedHouse, houseEntry, type House } from '../../adapter/houses.ts'
import type { JourneyProgress } from '../../adapter/journey.ts'
import { bindSceneButton } from '../../adapter/scene-button.ts'
import template from './scene.html?raw'
import './style.css'

declare const __GIFT_KIT__: { post: { title: string; invitation: string } }
const hasCoupon = (p: JourneyProgress) => p.souvenirs?.post === 'date'

function coupon() {
  const card = document.createElement('article')
  card.className = 'post-coupon'
  const title = document.createElement('h2'), invitation = document.createElement('p')
  title.textContent = __GIFT_KIT__.post.title
  invitation.textContent = __GIFT_KIT__.post.invitation
  card.append(title, invitation)
  return card
}

export const house: House = {
  id: 'post', title: 'Почта', anchor: 'workshop', template,
  mainPointOpen: p => !!p.parkBow,
  mainPointHint: 'Сначала открой мастерскую.',
  cookieHint: 'Чтобы открыть почту, нужна одна печенька.',
  openLabel: 'Открыта',
  souvenir(p) {
    if (hasCoupon(p)) return { item: 'Купон на свидание', label: 'Прочитать купон на свидание', render: coupon }
  },
  mount(section, journey, leave) {
    const el = (id: string) => section.querySelector<HTMLElement>('#' + id)!
    const letter = el('post-letter'), buy = el('buy-post'), retry = el('post-retry'), exit = el('leave-post')
    const message = el('post-message'), canvas = el('post-coating') as HTMLCanvasElement
    const card = coupon()
    letter.prepend(card)
    bindSceneButton(exit as HTMLButtonElement, leave)
    const ctx = canvas.getContext('2d', { willReadFrequently: true })
    if (!ctx) {
      canvas.hidden = true
      return {
        saving() {},
        show(p) {
          letter.hidden = !hasCoupon(p)
          message.textContent = hasCoupon(p) ? 'Купон на свидание теперь в твоём рюкзаке.' :
            'Этот браузер не может показать стираемое покрытие. Открой свою ссылку в другом браузере.'
          el('post-title').focus()
        },
      }
    }
    const { width, height } = canvas
    ctx.fillStyle = '#d6bbc1'
    ctx.fillRect(0, 0, width, height)
    ctx.fillStyle = '#9f7884'
    for (let x = 4; x < width; x += 8)
      for (let y = 4; y < height; y += 8) ctx.fillRect(x, y, 1, 1)
    ctx.font = 'bold 19px Georgia'
    ctx.textAlign = 'center'
    for (const [x, y] of [[55, 48], [160, 97], [265, 135]]) {
      ctx.strokeStyle = '#9f7884'
      ctx.strokeRect(x - 24, y - 18, 48, 36)
      ctx.fillText('✉', x, y + 6)
    }
    ctx.globalCompositeOperation = 'destination-out'
    ctx.lineWidth = 28
    ctx.lineCap = 'round'
    let pending: (() => void) | undefined
    let claiming = false, failed = false
    let pointer: number | undefined
    let previous: { x: number; y: number } | undefined

    const scratch = (event: PointerEvent) => {
      const rect = canvas.getBoundingClientRect()
      const x = (event.clientX - rect.left) * width / rect.width
      const y = (event.clientY - rect.top) * height / rect.height
      ctx.beginPath()
      if (previous) {
        ctx.moveTo(previous.x, previous.y)
        ctx.lineTo(x, y)
        ctx.stroke()
      } else {
        ctx.arc(x, y, ctx.lineWidth / 2, 0, Math.PI * 2)
        ctx.fill()
      }
      previous = { x, y }
      const pixels = ctx.getImageData(0, 0, width, height).data
      let cleared = 0
      for (let alpha = 3; alpha < pixels.length; alpha += 4) {
        if (pixels[alpha] < 128) cleared++
      }
      const stamps = [[55, 48], [160, 97], [265, 135]].filter(([cx, cy]) => {
        let exposed = 0
        for (let y = cy - 10; y < cy + 10; y++)
          for (let x = cx - 12; x < cx + 12; x++)
            if (pixels[(y * width + x) * 4 + 3] < 128) exposed++
        return exposed >= 360
      }).length
      message.textContent = 'Марки: ' + stamps + ' из 3 · Открыто ' + Math.floor(cleared / (width * height) * 100) + '% из 65%.'
      if (stamps === 3 && cleared >= width * height * .65) {
        claiming = true
        pending = journey.houseAction('claimSouvenir', { houseId: 'post', choiceId: 'date' }, hasCoupon)
        pending()
      }
    }

    canvas.addEventListener('pointerdown', event => {
      if (pending || !event.isPrimary || event.button !== 0) return
      pointer = event.pointerId
      canvas.setPointerCapture(event.pointerId)
      previous = undefined
      scratch(event)
    })
    canvas.addEventListener('pointermove', event => {
      if (!pending && event.pointerId === pointer) scratch(event)
    })
    canvas.addEventListener('pointerup', event => {
      if (!pending && event.pointerId === pointer) scratch(event)
    })
    canvas.addEventListener('lostpointercapture', event => {
      if (event.pointerId === pointer) pointer = undefined
    })
    buy.addEventListener('click', () => {
      pending = journey.houseAction('openHouse', { houseId: house.id }, p => hasOpenedHouse(p, house.id))
      pending()
    })
    bindSceneButton(retry as HTMLButtonElement, () => pending?.())

    function saving(error: boolean) {
      failed = error
      buy.hidden = true
      exit.hidden = retry.hidden = !error
      message.textContent = error ? 'Не удалось получить ответ от почты.' :
        claiming ? 'Кладём купон в рюкзак…' : 'Открываем почту…'
      if (error) retry.focus()
    }
    return {
      saving,
      show(p) {
        const { open, blocked, canBuy } = houseEntry(house, p)
        if (failed && !(claiming ? hasCoupon(p) : open)) return saving(true)
        pending = undefined
        claiming = failed = false
        const claimed = hasCoupon(p)
        buy.hidden = !canBuy
        exit.hidden = false
        retry.hidden = true
        letter.hidden = !open
        canvas.hidden = claimed
        card.setAttribute('aria-hidden', String(!claimed))
        message.textContent = claimed ? 'Купон на свидание теперь в твоём рюкзаке.' :
          blocked ?? (open ? 'Сотри три марки и открой хотя бы 65% купона, чтобы прочитать приглашение.' : 'Тебе письмо от Дуду. Внутри купон на свидание.')
        el('post-title').focus()
      },
    }
  },
}
