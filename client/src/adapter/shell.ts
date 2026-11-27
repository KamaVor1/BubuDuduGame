import { bindSceneButton } from './scene-button.ts'
import { pickupFrom } from './pickup.ts'
import { mountBaking } from './baking.ts'
import { mountTownMap } from './town-map.ts'
import { scooterCrossing } from '../domain/park.ts'
import { finishMotion } from './motion.ts'
import { cookieCell, kitchenSide, noteCell, noteVisible } from '../domain/kitchen.ts'
import { mountHouses, type House } from './houses.ts'
import { cipher } from '../domain/letter.ts'
import { hasSavedFinale, prepareFinale, resumeCachedFinale, resumeFinale, returnPath, type FinaleArt } from './finale.ts'
import type { CafeAttempt } from '../service/cafe.ts'
import type { AttemptResult, CafeResult, KitchenResult } from '../shared/attempt.ts'
import type { ShowStep } from './board-scene.ts'
import type { ParkAttempt } from '../service/park.ts'
import type { KitchenAttempt } from '../service/kitchen.ts'
import type { mountKitchen } from './kitchen-scene.ts'
import type { mountPark } from './park-scene.ts'
import { JourneySession, type CafeOrder, type JourneyView, type KitchenNote, type PhotoTicket, type JourneyProgress } from './journey.ts'

type BoardView = { hint(): void; selectSpoon(): void; close(): void }
type MountBoard = (parent: HTMLElement, attempt: CafeAttempt, show: ShowStep) => BoardView
type MountPark = (parent: HTMLElement, attempt: ParkAttempt, pause: (paused: boolean) => void,
  display: (result?: Extract<AttemptResult, { sceneId: 'park' }>) => void) => ReturnType<typeof mountPark>
type MountKitchen = (parent: HTMLElement, attempt: KitchenAttempt, solved: (result: KitchenResult) => void,
  changed: () => void) => ReturnType<typeof mountKitchen>
type SceneAttempt = CafeAttempt | ParkAttempt | KitchenAttempt

const sceneSaveScreens = {
  baking: { message: 'baking-status', retry: 'baking-retry', leave: 'leave-baking',
    busy: 'Сохраняем печенье…', error: 'Не удалось сохранить печенье. Повтори сохранение.' },
  kitchen: { message: 'note-saving', retry: 'note-retry',
    busy: 'Сохраняем находку…', error: 'Не удалось сохранить находку.' },
  cafe: { message: 'message', retry: 'cafe-retry', leave: 'leave',
    busy: 'Убираем обрывки в рюкзак…', error: 'Не удалось сохранить находку.' },
  photo: { message: 'ticket-saving', retry: 'photo-retry', leave: 'leave-photo',
    busy: 'Сохраняем обрывок…', error: 'Не удалось сохранить обрывок.' },
  kiosk: { message: 'kiosk-phase', retry: 'kiosk-retry', leave: 'leave-kiosk',
    busy: 'Сохраняем клавишу…', error: 'Не удалось сохранить клавишу.' },
  park: { message: 'park-status', retry: 'park-save-retry', leave: 'leave-park',
    busy: 'Сохраняем находки…', error: 'Не удалось сохранить находки.' },
  workshop: { message: 'workshop-message', retry: 'workshop-retry', leave: 'leave-workshop',
    busy: 'Сохраняем конверт…', error: 'Не удалось сохранить конверт.' },
}

function element(id: string) {
  const node = document.getElementById(id)
  if (!node) throw new Error('Missing element ' + id)
  return node
}

function updateText(id: string, value: string) {
  const node = element(id)
  if (node.textContent !== value) node.textContent = value
}

export class GameShell {
  private readonly town = mountTownMap()
  private readonly journeyId: string | null
  private readonly createAttempt: (identity: CafeResult) => CafeAttempt
  private readonly mount: MountBoard
  private nextId = 0
  private active?: { source: SceneAttempt; sceneId: AttemptResult['sceneId']; attemptId: number; completed: boolean }
  private fieldEntry = 'title'
  private kitchen?: ReturnType<typeof mountKitchen>
  private baking?: ReturnType<typeof mountBaking>
  private pendingBaking?: () => void
  private pickup?: ReturnType<typeof pickupFrom>
  private baked = false
  private park?: ReturnType<typeof mountPark>
  private board?: BoardView
  private photo?: { close(): void }
  private readonly journey?: JourneySession
  private readonly houses?: ReturnType<typeof mountHouses>
  private note?: KitchenNote
  private cafeOrder?: CafeOrder
  private ticket?: PhotoTicket
  private savingPhoto = false
  private key?: JourneyProgress['kioskKey']
  private bow?: JourneyProgress['parkBow']
  private kiosk?: { close(): void }
  private clue?: { close(): void }
  private postcardOpened = false
  private envelope?: JourneyProgress['workshopEnvelope']
  private workshop?: { close(): void }
  private savingWorkshop = false
  private savingKiosk = false
  private readonly openClue?: (card: HTMLElement) => { close(): void }

  constructor(createAttempt: (identity: CafeResult) => CafeAttempt, mount: MountBoard,
    createPark: (id: number) => ParkAttempt, mountCourse: MountPark,
    createKitchen: (id: number) => KitchenAttempt, mountTable: MountKitchen, journeyId: string | null = null,
    openPhoto?: (scene: HTMLElement, onFlip: () => void) => { close(): void },
    openKiosk?: (scene: HTMLElement, complete: () => void) => { close(): void },
    openClue?: (card: HTMLElement) => { close(): void },
    bonusFrame?: { image: string; description: string },
    openWorkshop?: (scene: HTMLElement, open: () => void, atDesk: boolean, latitude: string, longitude: string) => { close(): void }, finaleArt?: FinaleArt,
    houses?: House[]) {
    this.journeyId = journeyId
    this.openClue = openClue
    this.createAttempt = createAttempt
    this.mount = mount
    this.bindIntro()
    this.bindSceneButton('leave', () => this.leave())
    this.bindSceneButton('hint', () => this.board?.hint())
    this.bindSceneButton('spoon', () => this.board?.selectSpoon())
    const parkEntry = journeyId === null ? 'enter-park' : 'personal-park'
    const startPark = () => {
      if (this.active || (journeyId !== null && !this.key)) return
      const attempt = createPark(++this.nextId)
      this.begin(attempt, 'park', this.bow ? 'read-park-card' : parkEntry)
      element('park-card').hidden = true
      element('leave-park').hidden = false
      element('park-save-retry').hidden = true
      element('field').hidden = true
      element('park').hidden = false
      element('park-pause').hidden = true
      this.displayPark(attempt)
      this.park = mountCourse(element('park-course'), attempt, paused => {
        if (!this.acceptUpdate(attempt)) return
        element('park-pause').hidden = !paused
        this.displayPark(attempt)
        if (paused) element('resume-park').focus({ preventScroll: true })
        else if (attempt.readingHelp) element('accept-help').focus({ preventScroll: true })
      }, result => this.displayPark(attempt, result))
      element('leave-park').focus({ preventScroll: true })
    }
    this.bindSceneButton(parkEntry, () => { if (!this.bow) startPark() })
    this.bindSceneButton('leave-park', () => {
      if (this.active?.sceneId === 'park' && !(this.journey && this.active.completed)) this.leave()
    })
    element('retry-park').addEventListener('click', () => {
      if (this.active?.sceneId !== 'park' || this.active.completed) return
      this.leave()
      startPark()
    })
    element('open-help').addEventListener('click', () => {
      this.park?.help()
      element('accept-help').focus({ preventScroll: true })
    })
    element('accept-help').addEventListener('click', () => this.park?.chooseHelp(true))
    element('decline-help').addEventListener('click', () => this.park?.chooseHelp(false))
    element('resume-park').addEventListener('click', () => this.park?.resume())
    if (journeyId !== null) {
      const prepare = element('prepare-finale') as HTMLButtonElement
      prepare.addEventListener('click', async () => {
        if (!this.envelope || prepare.disabled) return
        prepare.disabled = true
        updateText('finale-status', 'Загружаем загадку, подсказку и открытку…')
        try {
          if (!finaleArt) throw Error('Не выбран комплект рисунков.')
          const path = await prepareFinale(journeyId, finaleArt, this.postcardOpened)
          if (!element('envelope-card').hidden) location.assign(path)
        } catch (error) {
          const reason = error instanceof Error && /[а-яё]/i.test(error.message) ? error.message :
            'Проверь сеть и свободное место на устройстве.'
          updateText('finale-status', 'Финал не подготовлен. ' + reason)
          updateText('prepare-finale', 'Повторить подготовку')
        } finally {
          prepare.disabled = false
        }
      })
      this.journey = new JourneySession(journeyId, view => {
        const returningToField = view.state === 'ready' && view.progress.stage === 'postcard' && location.hash === '#field'
        if (finaleArt && view.state === 'ready' && view.progress.workshopEnvelope && !this.savingWorkshop && !returningToField && !this.houses?.active() && element('baking').hidden) {
          void resumeFinale(journeyId, view.progress.stage === 'postcard', finaleArt).then(resumed => {
            if (!resumed) this.renderJourney(view)
          }).catch(() => {
            this.renderJourney({ state: 'error', operation: 'load' })
            updateText('journey-message', 'Не удалось восстановить финал. Проверь сеть и доступ к хранилищу.')
          })
        } else {
          this.renderJourney(view)
          if (finaleArt && view.state === 'error' && view.operation === 'load') {
            // The shell may be online while the progress API is still unavailable.
            void resumeCachedFinale(journeyId).catch(() => {})
          }
        }
      })
      if (houses) this.houses = mountHouses(houses, this.journey, this.town)
      this.bindSceneButton('park-save-retry', () => { if (this.active?.sceneId === 'park' && this.active.completed) void this.journey?.run() })
      this.bindSceneButton('read-park-card', () => { if (this.bow && !element('field').hidden) this.showBow() })
      this.bindSceneButton('leave-bow', () => this.leave())
      this.bindSceneButton('replay-park', () => { if (this.bow && !element('park-card').hidden) startPark() })
      this.bindSceneButton('read-bonus-photo', () => {
        if (element('read-bonus-photo').hidden || element('field').hidden) return
        if (bonusFrame) {
          const image = element('bonus-photo-image') as HTMLImageElement
          image.src = bonusFrame.image
          image.alt = bonusFrame.description
        }
        this.showCard('read-bonus-photo', 'bonus-photo-card', 'bonus-title')
      })
      this.bindSceneButton('leave-bonus-photo', () => this.leave())
      element('journey-retry').addEventListener('click', () => void this.journey?.run())
      this.bindSceneButton('note-retry', () => void this.journey?.run())
      this.bindSceneButton('read-order', () => this.showNote())
      this.bindSceneButton('kitchen-memory', () => { if (this.note) this.showNote(true) })
      this.bindSceneButton('enter-baking', () => {
        if (!this.note || element('field').hidden) return
        element('field').hidden = true
        element('baking').hidden = false
        element('leave-baking').hidden = false
        if (this.pendingBaking) {
          element('baking-retry').focus()
          return
        }
        element('baking-retry').hidden = true
        const attempt = ++this.nextId
        this.baking = mountBaking(() => {
          if (!this.baked) this.pickup = pickupFrom(element('baking-cookie'), ['cookie'])
          this.pendingBaking = this.journey!.sceneAction('baking', attempt)
          this.pendingBaking()
        })
      })
      this.bindSceneButton('baking-retry', () => this.pendingBaking?.())
      this.bindSceneButton('leave-baking', () => {
        if (element('baking').hidden || element('leave-baking').hidden) return
        this.closeBaking()
        element('field').hidden = false
        this.town.returnTo('kitchen-cell')
        element('enter-baking').focus()
      })
      this.bindSceneButton('personal-cafe', () => { if (this.note && !this.cafeOrder) this.enter() })
      this.bindSceneButton('replay-cafe', () => { if (this.cafeOrder && !element('cafe-card').hidden) this.enter() })
      this.bindSceneButton('cafe-retry', () => void this.journey?.run())
      this.bindSceneButton('read-cafe-card', () => {
        if (!this.cafeOrder || element('field').hidden) return
        this.showCard('read-cafe-card', 'cafe-card', 'cafe-card-title')
      })
      this.bindSceneButton('leave-card', () => this.leave())
      const startPhoto = () => {
        if (!openPhoto || !this.cafeOrder || this.active || this.photo) return
        const attemptId = ++this.nextId
        this.fieldEntry = this.ticket ? 'read-photo-card' : 'enter-photo'
        element('ticket-back').hidden = true
        updateText('ticket-saving', '')
        element('photo-retry').hidden = true
        element('leave-photo').hidden = false
        element('field').hidden = true
        const scene = element('photo-scene')
        scene.hidden = false
        this.photo = openPhoto(scene, () => {
          if (!this.photo || attemptId !== this.nextId || this.savingPhoto) return
          if (this.ticket) this.showTicket()
          else {
            this.savingPhoto = true
            void this.journey?.completeScene('photo', attemptId)
          }
        })
      }
      this.bindSceneButton('enter-photo', () => { if (!this.ticket && !element('field').hidden) startPhoto() })
      this.bindSceneButton('read-photo-card', () => { if (this.ticket && !element('field').hidden) this.showTicket() })
      this.bindSceneButton('replay-photo', () => { if (this.ticket && !element('ticket-back').hidden) startPhoto() })
      this.bindSceneButton('leave-photo', () => { if (this.photo && !this.savingPhoto) this.leave() })
      this.bindSceneButton('photo-retry', () => { if (this.savingPhoto) void this.journey?.run() })
      this.bindSceneButton('leave-ticket', () => this.leave())
      const startWorkshop = (atDesk = false) => {
        if (!this.bow || this.workshop || this.savingWorkshop || !openWorkshop) return
        const attemptId = ++this.nextId
        this.fieldEntry = this.envelope ? 'read-workshop-card' : 'enter-workshop'
        element('field').hidden = true
        element('envelope-card').hidden = true
        element('workshop-scene').hidden = false
        element('leave-workshop').hidden = false
        element('workshop-retry').hidden = true
        this.workshop = openWorkshop(element('workshop-scene'), () => {
          if (!this.workshop || attemptId !== this.nextId) return
          this.workshop.close()
          this.workshop = undefined
          if (this.envelope) this.showEnvelope()
          else {
            this.savingWorkshop = true
            void this.journey?.completeScene('workshop', attemptId)
          }
        }, atDesk, ...this.letterCoordinates())
        if (!atDesk) element('workshop-title').focus()
      }
      this.bindSceneButton('enter-workshop', () => { if (!this.envelope && !element('field').hidden) startWorkshop() })
      this.bindSceneButton('read-workshop-card', () => { if (this.envelope && !element('field').hidden) this.showEnvelope() })
      this.bindSceneButton('replay-note', () => { if (this.envelope && !element('envelope-card').hidden) startWorkshop(true) })
      this.bindSceneButton('replay-workshop', () => { if (this.envelope && !element('envelope-card').hidden) startWorkshop() })
      this.bindSceneButton('leave-workshop', () => { if (this.workshop) this.leave() })
      this.bindSceneButton('leave-envelope', () => this.leave())
      this.bindSceneButton('workshop-retry', () => { if (this.savingWorkshop) void this.journey?.run() })
      const startKiosk = () => {
        if (!this.ticket || this.kiosk || this.savingKiosk || !openKiosk) return
        const attemptId = ++this.nextId
        this.clue?.close()
        this.clue = undefined
        this.fieldEntry = this.key ? 'read-kiosk-card' : 'enter-kiosk'
        element('field').hidden = true
        element('kiosk-card').hidden = true
        const scene = element('music-kiosk')
        scene.hidden = false
        element('leave-kiosk').hidden = false
        element('kiosk-retry').hidden = true
        this.kiosk = openKiosk(scene, () => {
          if (!this.kiosk || attemptId !== this.nextId) return
          this.kiosk.close()
          this.kiosk = undefined
          if (this.key) this.showKey()
          else {
            this.savingKiosk = true
            void this.journey?.completeScene('kiosk', attemptId)
          }
        })
        element('kiosk-title').focus()
      }
      this.bindSceneButton('enter-kiosk', () => { if (!this.key && !element('field').hidden) startKiosk() })
      this.bindSceneButton('read-kiosk-card', () => { if (this.key && !element('field').hidden) this.showKey() })
      this.bindSceneButton('replay-kiosk', () => { if (this.key && !element('kiosk-card').hidden) startKiosk() })
      this.bindSceneButton('leave-key', () => this.leave())
      this.bindSceneButton('leave-kiosk', () => { if (this.kiosk) this.leave() })
      this.bindSceneButton('kiosk-retry', () => { if (this.savingKiosk) void this.journey?.run() })
      this.bindSceneButton('leave-note', () => this.leave())
      const startKitchen = () => {
        if (this.active) return
        const attempt = createKitchen(++this.nextId)
        this.begin(attempt, 'kitchen', this.note ? 'kitchen-memory' : 'enter-kitchen')
        element('field').hidden = true
        element('kitchen-note').hidden = true
        element('personal-kitchen').hidden = false
        let packedCookie = false
        const displayKitchen = () => {
          if (!this.acceptUpdate(attempt)) return
          const scene = element('cookie-scene')
          const wasReading = !scene.hidden
          if (attempt.readingCookie && !packedCookie && !this.note) {
            packedCookie = true
            const fly = pickupFrom(element('kitchen-table'), ['cookie'],
              (cookieCell.col + .5) / kitchenSide, (cookieCell.row + .5) / kitchenSide)
            if (fly) {
              void Promise.resolve(fly(element('kitchen-bag'))).then(displayKitchen)
              return
            }
          }
          scene.hidden = !attempt.readingCookie
          element('kitchen-puzzle').hidden = !!attempt.readingCookie
          const hint = attempt.hint
          const direction = hint && (hint.from.col !== hint.to.col ? (hint.to.col > hint.from.col ? 'вправо' : 'влево') :
            (hint.to.row > hint.from.row ? 'вниз' : 'вверх'))
          updateText('kitchen-hint', noteVisible(attempt.table) ? 'Вот записка! Нажми на неё, чтобы прочитать.' :
            hint ? 'Сдвинь выделенный предмет на клетку ' + direction + '.' : '')
          if (attempt.readingCookie) element('return-to-table').focus()
          else if (wasReading) element('kitchen-table').focus()
        }
        displayKitchen()
        this.kitchen = mountTable(element('kitchen-table'), attempt, result => {
          if (!this.acceptUpdate(attempt, result)) return
          if (this.note) {
            this.leave()
            return
          }
          this.pickup = pickupFrom(element('kitchen-table'), ['note'],
            (noteCell.col + .5) / kitchenSide, (noteCell.row + .5) / kitchenSide)
          if (this.pickup) {
            element('personal-kitchen').inert = true
            updateText('kitchen-hint', 'Нашли записку! Кладём её в рюкзак…')
          }
          else {
            this.closeAttempt()
            this.showNote()
          }
          void this.journey?.completeKitchen(result.attemptId)
        }, displayKitchen)
        element('leave-kitchen').focus()
      }
      this.bindSceneButton('enter-kitchen', () => { if (!this.note) startKitchen() })
      this.bindSceneButton('replay-kitchen', () => { if (this.note) startKitchen() })
      this.bindSceneButton('leave-kitchen', () => { if (this.kitchen) this.leave() }, 'button')
      this.bindSceneButton('kitchen-help', () => this.kitchen?.hint())
      this.bindSceneButton('kitchen-reset', () => this.kitchen?.reset(), 'button')
      this.bindSceneButton('return-to-table', () => this.kitchen?.returnToTable())
      void this.journey.run()
      return
    }
    this.showArrival()
    this.bindSceneButton('enter', () => this.enter())

  }

  private renderJourney(view: JourneyView) {
    if (this.active?.sceneId === 'kitchen' && this.active.completed && this.pickup) {
      if (view.state === 'ready' || view.state === 'error') {
        const fly = this.pickup
        this.pickup = undefined
        const reveal = () => {
          element('personal-kitchen').inert = false
          this.closeAttempt()
          this.showNote()
          this.renderJourney(view)
        }
        if (view.state === 'ready' && view.progress.kitchenNote && !view.conflict) {
          void Promise.resolve(fly(element('kitchen-bag'))).then(reveal)
        } else reveal()
        return
      }
    }
    if (view.state !== 'ready' && view.operation !== 'load' && view.operation !== 'confirm') {
      if (view.operation === 'house') {
        this.houses?.saving(view.state === 'error')
        return
      }
      const screen = sceneSaveScreens[view.operation]
      if ('leave' in screen) element(screen.leave).hidden = view.operation !== 'baking' || view.state === 'busy'
      const retry = element(screen.retry)
      retry.hidden = view.state !== 'error'
      updateText(screen.message, view.state === 'busy' ? screen.busy : screen.error)
      if (view.state === 'error') retry.focus()
      return
    }
    const ready = view.state === 'ready'
    const follow = element('follow') as HTMLButtonElement
    follow.disabled = !ready
    element('journey-status').hidden = ready
    element('journey-retry').hidden = view.state !== 'error'
    if (view.state !== 'ready') {
      const loading = view.operation === 'load'
      const message = view.state === 'busy'
        ? (loading ? 'Открываем твою тропинку…' : 'Сохраняем переход…')
        : (loading ? 'Не удалось открыть тропинку.' : 'Не удалось подтвердить переход.')
      updateText('journey-message', message)
      if (view.state === 'error') element('journey-retry').focus()
      return
    }
    const field = view.progress.stage !== 'intro'
    if (view.conflict) this.pickup = undefined
    this.baked = !!view.progress.bakingReward
    if (!element('baking').hidden && view.conflict) {
      this.pendingBaking = undefined
      this.closeBaking()
    }
    const finishedCafe = this.active?.sceneId === 'cafe' && this.active.completed
    if (finishedCafe) {
      this.closeAttempt()
      element('cafe').hidden = true
      element('cafe-retry').hidden = true
      element('leave').hidden = false
    }
    const finishedPark = this.active?.sceneId === 'park' && this.active.completed
    if (finishedPark) {
      this.closeAttempt()
      element('park').hidden = true
    }
    this.postcardOpened = view.progress.stage === 'postcard'
    this.envelope = view.progress.workshopEnvelope
    const openedEnvelope = this.savingWorkshop && !view.conflict
    if (this.savingWorkshop) element('workshop-scene').hidden = true
    this.savingWorkshop = false
    this.bow = view.progress.parkBow
    const played = this.savingKiosk && !view.conflict
    if (this.savingKiosk) element('music-kiosk').hidden = true
    this.savingKiosk = false
    this.key = view.progress.kioskKey
    const flipped = this.savingPhoto && !view.conflict
    this.savingPhoto = false
    this.ticket = view.progress.photoTicket
    if (view.conflict && this.photo) {
      this.photo.close()
      this.photo = undefined
      element('photo-scene').hidden = true
    }
    this.note = view.progress.kitchenNote
    this.cafeOrder = view.progress.cafeOrder
    if (view.conflict) element('kitchen-note').hidden = true
    const reading = !element('kitchen-note').hidden
    if (!field) {
      this.showArrival()
      return
    }
    const justMet = !element('intro').hidden
    element('intro').hidden = true
    element('arrive-home').hidden = true
    element('field').removeAttribute('data-arrival')
    element('field').hidden = reading
    element('demo-note').hidden = true
    element('personal-note').hidden = false
    const currentCell = this.envelope ? 'workshop' : this.bow ? 'park' : this.key ? 'kiosk' : this.ticket ? 'photo' : this.cafeOrder ? 'cafe' : 'kitchen'
    const nextCell = !this.note ? 'kitchen' : !this.cafeOrder ? 'cafe' : !this.ticket ? 'photo' :
      !this.key ? 'kiosk' : !this.bow ? 'park' : !this.envelope ? 'workshop' : undefined
    this.town.update(currentCell, nextCell, this.baked)
    for (const scene of ['kitchen', 'cafe', 'photo', 'kiosk', 'park', 'workshop']) {
      const current = scene === currentCell
      const cell = element(scene + '-cell')
      cell.classList.toggle('here', current)
      cell.classList.toggle('next-stop', scene === nextCell)
      if (current) cell.setAttribute('aria-current', 'location')
      else cell.removeAttribute('aria-current')
      element(scene + '-token').classList.toggle('bubu-token', current)
      element(scene + '-location').hidden = !current
    }
    updateText('cafe-token', this.cafeOrder ? '' : '☕')
    element('cafe-cell').classList.toggle('open', !!this.note)
    updateText('cafe-availability', this.note ? 'Открыта' : 'Закрыта')
    element('personal-cafe').hidden = !this.note || !!this.cafeOrder
    element('read-cafe-card').hidden = !this.cafeOrder
    element('box-contents').hidden = !this.cafeOrder
    if (this.cafeOrder) updateText('box-contents', 'В фотобудке ждёт разорванный снимок')
    element('photo-cell').classList.toggle('open', !!this.cafeOrder)
    element('enter-photo').hidden = !this.cafeOrder || !!this.ticket
    element('read-photo-card').hidden = !this.ticket
    element('kiosk-cell').classList.toggle('open', !!this.ticket)
    element('enter-kiosk').hidden = !this.ticket || !!this.key
    element('read-kiosk-card').hidden = !this.key
    element('personal-park').hidden = !this.key || !!this.bow
    element('read-park-card').hidden = !this.bow
    element('read-bonus-photo').hidden = !view.progress.backpack.includes('Бонусный снимок')
    element('enter-workshop').hidden = !this.bow || !!this.envelope
    element('read-workshop-card').hidden = !this.envelope
    element('workshop-cell').classList.toggle('open', !!this.bow)
    updateText('workshop-name', 'Мастерская')
    updateText('workshop-status', this.bow ? 'Открыта' : 'После парка')
    element('park-cell').classList.toggle('open', !!this.key)
    updateText('park-name', 'Парк')
    updateText('kiosk-name', 'Музыкальный киоск')
    updateText('kiosk-status', this.ticket ? 'Открыт' : 'После фотобудки')
    updateText('photo-name', 'Фотобудка')
    updateText('photo-status', this.cafeOrder ? 'Открыта' : 'Закрыта')
    element('read-order').hidden = !this.note
    element('kitchen-memory').hidden = !this.note
    element('enter-kitchen').hidden = !!this.note
    element('baking-cell').hidden = !this.note
    element('baking-label').hidden = !!this.note
    const cookies = view.progress.cookies
    updateText('balance', cookies + (cookies === 1 ? ' печенька' : cookies === 0 ? ' печенек' : ' печеньки'))
    updateText('cookie-count', '× ' + cookies)
    if (this.note) {
      const [lat, lon] = this.letterCoordinates()
      const masked = cipher(lat, lon)
      const latitude = this.envelope ? lat : masked.latitude
      const longitude = this.envelope ? lon : masked.longitude
      if (this.envelope) {
        updateText('envelope-latitude', latitude)
        updateText('envelope-longitude', longitude)
      }
      if (this.bow) {
        updateText('bow-latitude', latitude)
        updateText('bow-longitude', longitude)
      }
      updateText('latitude', latitude)
      updateText('longitude', longitude)
      if (this.ticket) {
        updateText('ticket-latitude', latitude)
        updateText('ticket-longitude', longitude)
      }
      if (this.key) {
        updateText('key-latitude', latitude)
        updateText('key-longitude', longitude)
      }
      if (this.cafeOrder) {
        updateText('card-latitude', latitude)
        updateText('card-longitude', longitude)
      }
    }
    this.houses?.update(view.progress, currentCell)
    if (!element('baking').hidden) {
      this.pendingBaking = undefined
      element('field').hidden = true
      element('baking-retry').hidden = true
      element('leave-baking').hidden = false
      updateText('baking-status', 'Печенье украшено! В рюкзаке 🍪 × ' + view.progress.cookies)
      element('leave-baking').focus()
      this.collectAt('baking-bag')
      return
    }
    if (this.houses?.active()) return
    if (finishedCafe && this.cafeOrder && !view.conflict) this.showCard('read-cafe-card', 'cafe-card', 'cafe-card-title')
    else if (openedEnvelope) this.showEnvelope()
    else if (finishedPark && this.bow && !view.conflict) this.showBow()
    else if (played) this.showKey()
    else if (flipped) this.showTicket()
    else if (reading) this.showNote()
    else if (justMet && !this.note) element('enter-kitchen').click()
    else element('title').focus()
    this.collectAt(finishedCafe ? 'cafe-bag' : 'open-backpack')
  }

  private collectAt(id: string) {
    this.pickup?.(element(id))
    this.pickup = undefined
  }

  private closeBaking() {
    this.baking?.close()
    this.baking = undefined
    element('baking').hidden = true
  }

  private showCard(entry: string, cardId: string, title: string, onShow?: (card: HTMLElement) => void) {
    this.fieldEntry = entry
    element('field').hidden = true
    const card = element(cardId)
    card.hidden = false
    onShow?.(card)
    element(title).focus()
  }

  private letterCoordinates(): [string, string] {
    const clues = [this.cafeOrder, this.ticket, this.key, this.bow, this.envelope]
    const part = (whole: string, key: 'latitudeDigits' | 'longitudeDigits') =>
      whole + ',' + clues.map(clue => clue?.[key] ?? '').join('').padEnd(5, '□')
    return [part(this.note!.latitudeWhole, 'latitudeDigits'), part(this.note!.longitudeWhole, 'longitudeDigits')]
  }

  private showEnvelope() {
    element('workshop-scene').hidden = true
    this.showCard('read-workshop-card', 'envelope-card', 'envelope-title')
    if (this.journeyId) void hasSavedFinale(this.journeyId).then(saved => {
      if (saved) {
        const savedLink = element('saved-finale') as HTMLAnchorElement
        savedLink.href = returnPath(this.journeyId!)
        savedLink.hidden = false
        updateText('prepare-finale', 'Проверить обновление')
        updateText('finale-status', 'Комплект готов на этом устройстве.')
      }
    }).catch(() => {})
  }

  private showBow() {
    this.showCard('read-park-card', 'park-card', 'bow-title')
  }

  private showKey() {
    element('music-kiosk').hidden = true
    this.showCard('read-kiosk-card', 'kiosk-card', 'key-title', card => {
      this.clue = this.openClue?.(card)
    })
  }

  private showTicket() {
    this.photo?.close()
    this.photo = undefined
    element('photo-scene').hidden = true
    this.showCard('read-photo-card', 'ticket-back', 'ticket-title')
  }

  private showNote(memory = false) {
    this.fieldEntry = memory ? 'kitchen-memory' : 'read-order'
    element('personal-kitchen').hidden = true
    element('field').hidden = true
    element('kitchen-note').hidden = false
    element('order-form').hidden = !this.note
    element('memory-item').hidden = !memory
    element('replay-kitchen').hidden = !memory
    updateText('note-title', memory ? 'Находка из дома' : 'Записка со звездой')
    element('note-retry').hidden = true
    updateText('note-saving', '')
    if (this.note) {
      updateText('order-text', this.note.order)
    }
    element('note-title').focus()
  }

  private displayPark(attempt: ParkAttempt, result?: Extract<AttemptResult, { sceneId: 'park' }>) {
    if (!this.acceptUpdate(attempt, result)) return
    const away = !element('park-pause').hidden
    element('park-help').hidden = away || !attempt.readingHelp
    element('open-help').hidden = !!result || attempt.paused || !attempt.helpAvailable
    element('retry-park').hidden = !!result || attempt.paused
    element('park-guide').hidden = !!result
    element('park-controls').hidden = !!result || attempt.paused
    const atScooter = attempt.checkpoint === scooterCrossing.bench
    updateText('park-help-question', atScooter ? 'Попросить мишку уступить дорожку при следующем прыжке?' : 'Приблизить берег для следующего прыжка?')
    if (result && this.journey) {
      void this.journey.completeScene('park', result.attemptId, result.bonusPhoto)
      return
    }
    let message = ''
    if (attempt.bonusPhoto) message = this.journey ? 'Снимок найден.' : 'Демоснимок найден.'
    if (result) {
      message = 'На банте от шариков — последний обрывок! ' + (result.bonusPhoto ? 'Снимок из парка тоже у нас.' : 'Снимок остался у пруда.')
      element('leave-park').focus({ preventScroll: true })
    } else if (attempt.helpArmed) {
      message += atScooter ? ' Мишка тебя заметил! Прыгай — он уступит дорожку.' : ' Помощь включена. Прыгай у края берега.'
    }
    updateText('park-status', message.trim())
  }

  private bindSceneButton(id: string, activate: () => void, touchScope: 'screen' | 'button' = 'screen') {
    bindSceneButton(element(id) as HTMLButtonElement, () => { void this.town.enter(id, activate) }, touchScope)
  }

  private bindIntro() {
    const intro = element('intro')
    const lines = intro.querySelectorAll<HTMLElement>('.intro-lines p')
    const next = element('next-line')
    const follow = element('follow')
    let current = 0
    element('arrive-home').addEventListener('click', () => this.town.yard(() => {
      current = 0
      lines.forEach((line, i) => { line.hidden = i !== 0 })
      intro.setAttribute('data-place', 'yard')
      element('portrait').style.backgroundPositionX = '0%'
      next.hidden = false
      follow.hidden = true
      element('field').hidden = true
      intro.hidden = false
      next.focus()
    }))
    intro.addEventListener('keydown', event => {
      if (event.key === 'Enter' && event.repeat) event.preventDefault()
    })
    next.addEventListener('click', async () => {
      if (intro.inert || current >= lines.length - 1) return
      const curtain = element('home-curtain')
      const fade = current === 0 && typeof curtain.animate === 'function' && !matchMedia('(prefers-reduced-motion: reduce)').matches
      if (fade) {
        intro.inert = true
        curtain.style.opacity = '1'
        await finishMotion(curtain.animate([{ opacity: 0 }, { opacity: 1 }], 350), 350)
      }
      lines[current].hidden = true
      current++
      intro.setAttribute('data-place', 'kitchen')
      lines[current].hidden = false
      element('portrait').style.backgroundPositionX = `${current * 50}%`
      if (fade) {
        curtain.style.opacity = '0'
        await finishMotion(curtain.animate([{ opacity: 1 }, { opacity: 0 }], 450), 450)
        intro.inert = false
        next.focus()
      }
      if (current === lines.length - 1) {
        next.hidden = true
        follow.hidden = false
        follow.focus()
      }
    })
    follow.addEventListener('click', () => {
      if (this.journey) {
        void this.journey.run('confirm')
        return
      }
      intro.hidden = true
      element('arrive-home').hidden = true
      element('field').removeAttribute('data-arrival')
      element('enter').hidden = element('enter-park').hidden = false
      element('field').hidden = false
      element('title').focus()
    })
  }

  private showArrival() {
    element('intro').hidden = true
    element('field').hidden = false
    element('field').setAttribute('data-arrival', '')
    element('arrive-home').hidden = false
    element('arrive-home').focus({ preventScroll: true })
  }

  private enter() {
    if (this.active) return
    const attempt = this.createAttempt({ sceneId: 'cafe', attemptId: ++this.nextId })
    this.begin(attempt, 'cafe', this.cafeOrder ? 'read-cafe-card' : this.journey ? 'personal-cafe' : 'enter')
    element('cafe-card').hidden = true
    element('field').hidden = true
    element('cafe').hidden = false
    this.display(attempt, '', undefined, false)
    this.board = this.mount(element('board'), attempt, (source, message, result) => this.display(source, message, result))
    element('leave').focus({ preventScroll: true })
  }

  private display(source: CafeAttempt, message: string, result?: AttemptResult, sceneReady = true) {
    if (!this.acceptUpdate(source, result)) return
    updateText('fragments', String(source.fragments))
    if (result && this.journey && !this.cafeOrder) this.pickup = pickupFrom(element('board'), ['note', 'cookie'])
    element('board').hidden = !!result
    const hint = element('hint') as HTMLButtonElement
    hint.hidden = !!result
    hint.disabled = !sceneReady || !source.ready
    const spoon = element('spoon') as HTMLButtonElement
    spoon.hidden = !!result
    spoon.disabled = hint.disabled || !source.spoons
    spoon.setAttribute('aria-pressed', String(source.spoonSelected))
    updateText('spoon', 'Ложка × ' + source.spoons)
    updateText('message', result ? 'Всё на местах! Из пяти клочков сложился фрагмент координат.' : message)
    if (result) {
      this.board?.close()
      this.board = undefined
      if (this.journey && !this.cafeOrder) {
        void this.journey.completeScene('cafe', result.attemptId)
        return
      }
      element('leave').focus({ preventScroll: true })
    }
  }

  private begin(source: SceneAttempt, sceneId: AttemptResult['sceneId'], fieldEntry: string) {
    const attemptId = 'identity' in source ? source.identity.attemptId : source.attemptId
    this.active = { source, sceneId, attemptId, completed: false }
    this.fieldEntry = fieldEntry
  }

  private acceptUpdate(source: SceneAttempt, result?: AttemptResult) {
    const active = this.active
    if (!active || active.source !== source || active.completed) return false
    if (result) {
      if (result.sceneId !== active.sceneId || result.attemptId !== active.attemptId) return false
      active.completed = true
    }
    return true
  }

  private closeAttempt() {
    const active = this.active
    this.active = undefined
    active?.source.cancel()
    this.board?.close()
    this.board = undefined
    this.park?.close()
    this.park = undefined
    this.kitchen?.close()
    this.kitchen = undefined
  }

  private leave() {
    this.workshop?.close()
    this.workshop = undefined
    element('workshop-scene').hidden = true
    element('envelope-card').hidden = true
    element('park-card').hidden = true
    element('bonus-photo-card').hidden = true
    this.kiosk?.close()
    this.kiosk = undefined
    this.clue?.close()
    this.clue = undefined
    element('kiosk-card').hidden = true
    this.closeAttempt()
    this.photo?.close()
    this.photo = undefined
    element('photo-scene').hidden = true
    element('ticket-back').hidden = true
    element('music-kiosk').hidden = true
    element('cafe-card').hidden = true
    element('kitchen-note').hidden = true
    element('personal-kitchen').hidden = true
    element('park').hidden = true
    element('cafe').hidden = true
    element('field').hidden = false
    const entry = element(this.fieldEntry)
    this.town.returnTo(entry.closest('li')?.id ?? '')
    entry.focus()
  }
}
