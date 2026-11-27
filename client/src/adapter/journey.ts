

export type KitchenNote = { order: string; latitudeWhole: string; longitudeWhole: string }
export type CafeOrder = { photoPieces: number; strawberry: boolean; latitudeDigits: string; longitudeDigits: string }
export type PhotoTicket = { latitudeDigits: string; longitudeDigits: string }
export type JourneyProgress = { stage: 'intro' | 'field' | 'postcard'; cookies: number; backpack: string[]; kitchenNote?: KitchenNote; bakingReward?: boolean; cafeOrder?: CafeOrder; photoTicket?: PhotoTicket; kioskKey?: PhotoTicket; parkBow?: PhotoTicket; workshopEnvelope?: PhotoTicket; openedHouses?: string[]; souvenirs?: Record<string, string> }
type Scene = 'kitchen' | 'baking' | 'cafe' | 'photo' | 'kiosk' | 'park' | 'workshop'
type Operation = 'load' | 'confirm' | 'house' | Scene
export type JourneyView =
  | { state: 'busy' | 'error'; operation: Operation }
  | { state: 'ready'; progress: JourneyProgress; conflict?: boolean }

// getRandomValues is available over HTTP on the local Wi-Fi network.
export function newActionId() {
  const bytes = crypto.getRandomValues(new Uint8Array(16))
  bytes[6] = (bytes[6] & 15) | 64
  bytes[8] = (bytes[8] & 63) | 128
  const hex = Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('')
  return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join('-')
}

export class JourneySession {
  private readonly path: string
  private readonly actionId = newActionId()
  private sceneCommand?: { type: 'completeScene'; actionId: string; sceneId: Scene; attemptId: string; bonusPhoto?: boolean }
    | { type: string; actionId: string }
  private houseAccepted?: (progress: JourneyProgress) => boolean
  private operation: Operation = 'load'
  private busy = false
  private readonly render: (view: JourneyView) => void
  private readonly request: typeof fetch

  constructor(id: string, render: (view: JourneyView) => void, request: typeof fetch = (...args) => fetch(...args)) {
    this.path = '/api/journeys/' + encodeURIComponent(id)
    this.render = render
    this.request = request
  }

  completeKitchen(attemptId: number) {
    return this.completeScene('kitchen', attemptId)
  }

  houseAction(type: string, fields: Record<string, string>, accepted: (progress: JourneyProgress) => boolean) {
    const command = { ...fields, type, actionId: newActionId() }
    return () => {
      if (this.busy) return
      this.sceneCommand = command
      this.houseAccepted = accepted
      return this.run('house')
    }
  }

  completeScene(sceneId: Scene, attemptId: number, bonusPhoto?: boolean) {
    return this.sceneAction(sceneId, attemptId, bonusPhoto)()
  }

  sceneAction(sceneId: Scene, attemptId: number, bonusPhoto?: boolean) {
    const command = { type: 'completeScene' as const, sceneId, attemptId: String(attemptId), actionId: newActionId(), bonusPhoto }
    return () => {
      if (this.busy) return
      this.sceneCommand = command
      return this.run(sceneId)
    }
  }

  async run(operation = this.operation) {
    if (this.busy) return
    this.busy = true
    this.operation = operation
    this.render({ state: 'busy', operation })
    const controller = new AbortController()
    const timeout = setTimeout(() => controller.abort(), 10000)
    try {
      const response = operation === 'load'
        ? await this.request(this.path, { cache: 'no-store', signal: controller.signal })
        : await this.request(this.path + '/actions', {
          method: 'POST',
          signal: controller.signal,
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(operation === 'confirm' ? { type: 'confirmIntro', actionId: this.actionId } : this.sceneCommand)
        })
      const conflict = (operation !== 'load' && operation !== 'confirm') && response.status === 409
      if (!response.ok && !conflict) throw new Error('Journey request failed')
      const progress = await response.json()
      if ((progress.openedHouses != null && (!Array.isArray(progress.openedHouses) || progress.openedHouses.some((id: unknown) => typeof id !== 'string'))) ||
        (progress.souvenirs != null && (typeof progress.souvenirs !== 'object' || Array.isArray(progress.souvenirs) ||
          Object.entries(progress.souvenirs).some(([key, value]) => !progress.openedHouses?.includes(key) || typeof value !== 'string'))) ||
        (!conflict && operation === 'house' && !this.houseAccepted?.(progress))) throw Error('Invalid house progress')
      const note = progress.kitchenNote
      if ((progress.bakingReward != null && typeof progress.bakingReward !== 'boolean') ||
        (progress.bakingReward && !note) || (operation === 'baking' && !conflict && progress.bakingReward !== true)) {
        throw new Error('Invalid baking reward')
      }
      if ((operation === 'kitchen' && !conflict && !note) || (note != null && (progress.stage === 'intro' ||
        typeof note.order !== 'string' || !note.order.trim() || ![note.latitudeWhole, note.longitudeWhole]
          .every(value => typeof value === 'string' && /^[+-]?\d{1,3}$/.test(value))))) {
        throw new Error('Invalid kitchen note')
      }
      const order = progress.cafeOrder
      if ((operation === 'cafe' && !conflict && !order) || (order != null && (!note ||
        order.photoPieces !== 6 || order.strawberry !== true || ![order.latitudeDigits, order.longitudeDigits]
          .every(value => typeof value === 'string' && /^\d$/.test(value))))) {
        throw new Error('Invalid cafe order')
      }
      const ticket = progress.photoTicket
      if ((operation === 'photo' && !conflict && !ticket) || (ticket != null && (!order ||
        ![ticket.latitudeDigits, ticket.longitudeDigits].every(value => typeof value === 'string' && /^\d$/.test(value))))) {
        throw new Error('Invalid photo ticket')
      }
      const key = progress.kioskKey
      if ((operation === 'kiosk' && !conflict && !key) || (key != null && (!ticket ||
        ![key.latitudeDigits, key.longitudeDigits].every(value => typeof value === 'string' && /^\d$/.test(value))))) {
        throw new Error('Invalid kiosk key')
      }
      const bow = progress.parkBow
      if ((operation === 'park' && !conflict && !bow) || (bow != null && (!key ||
        ![bow.latitudeDigits, bow.longitudeDigits].every(value => typeof value === 'string' && /^(?:\d|\d{3})$/.test(value))))) {
        throw new Error('Invalid park bow')
      }
      const envelope = progress.workshopEnvelope
      if ((operation === 'workshop' && !conflict && !envelope) || (envelope != null && (!bow ||
        ![envelope.latitudeDigits, envelope.longitudeDigits].every(value => typeof value === 'string' && /^\d?$/.test(value))))) {
        throw new Error('Invalid workshop envelope')
      }
      if (!['intro', 'field', 'postcard'].includes(progress.stage) || (progress.stage === 'postcard' && !envelope) || !Number.isInteger(progress.cookies)
        || !Array.isArray(progress.backpack) || !progress.backpack.every((item: unknown) => typeof item === 'string')
        || (operation === 'confirm' && progress.stage === 'intro')) {
        throw new Error('Invalid journey progress')
      }
      if (conflict) {
        this.sceneCommand = undefined
        this.operation = 'load'
        this.render({ state: 'ready', progress, conflict: true })
      } else {
        this.render({ state: 'ready', progress })
      }
    } catch {
      this.render({ state: 'error', operation })
    } finally {
      clearTimeout(timeout)
      this.busy = false
    }
  }
}
