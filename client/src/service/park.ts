import { benches, gaps, park, parkHelp, scooterCrossing } from '../domain/park.ts'
import type { AttemptResult } from '../shared/attempt.ts'

type Hold = { pointerId: number; startedAt: number; simulatedMs: number; releaseMs?: number }

export class ParkAttempt {
  readonly attemptId: number
  private away = false
  readingHelp = false
  checkpoint = park.gateX
  falls = 0
  bonusPhoto = false
  helpArmed = false
  private closed = false
  private hold?: Hold
  private lastStepAt?: number

  constructor(attemptId: number) {
    this.attemptId = attemptId
  }

  get paused() { return this.away || this.readingHelp }
  get helpAvailable() { return this.falls >= parkHelp.fallsBeforeOffer && !this.helpArmed }

  passBench(x: number) {
    for (const bench of benches) {
      if (bench > this.checkpoint && x >= bench) {
        this.checkpoint = bench
        this.falls = 0
        this.helpArmed = false
      }
    }
  }

  clearPassedGap(groundedX: number) {
    if (!this.falls) return false
    const gap = this.checkpoint === scooterCrossing.bench ? scooterCrossing : gaps.find(item => item.start >= this.checkpoint)
    if (!gap || groundedX < gap.end) return false
    this.falls = 0
    this.helpArmed = false
    return true
  }

  fall() {
    this.falls++
    this.reset()
    return this.checkpoint
  }

  openHelp(time: number) {
    if (this.closed || this.paused || !this.helpAvailable) return
    if (this.hold) this.release(this.hold.pointerId, time)
    this.readingHelp = true
  }

  chooseHelp(accept: boolean) {
    if (!this.readingHelp || this.away || this.closed) return
    this.readingHelp = false
    this.helpArmed = accept
    this.lastStepAt = undefined
  }

  collectPhoto() { this.bonusPhoto = true }

  finish(): Extract<AttemptResult, { sceneId: 'park' }> | undefined {
    if (this.closed || this.paused) return
    this.cancel()
    return { sceneId: 'park', attemptId: this.attemptId, bonusPhoto: this.bonusPhoto }
  }

  // Frames and pointer events share a clock. Finish the preceding ticks before changing input.
  advanceTo(time: number, tick: () => void) {
    if (this.closed || this.paused) return
    const stepMs = 1000 / park.fps
    this.lastStepAt = Math.max(this.lastStepAt ?? time, time - 250)
    while (!this.closed && !this.paused && this.lastStepAt + stepMs <= time) {
      this.lastStepAt += stepMs
      tick()
    }
  }

  press(pointerId: number, time: number, grounded: boolean) {
    if (this.closed || this.paused || !grounded) return
    if (this.hold && this.hold.releaseMs === undefined) return
    this.hold = { pointerId, startedAt: time, simulatedMs: 0 }
    this.helpArmed = false
    return park.launchVelocity
  }

  release(pointerId: number, time: number) {
    if (this.hold?.pointerId !== pointerId || this.hold.releaseMs !== undefined) return
    this.hold.releaseMs = Math.max(0, time - this.hold.startedAt)
  }

  // Match the real duration of the gesture even when several physics ticks share a frame.
  velocityAfterStep(velocityY: number, seconds: number) {
    if (!this.hold || this.paused) return velocityY
    this.hold.simulatedMs += seconds * 1000
    if (this.hold.releaseMs === undefined || this.hold.simulatedMs < this.hold.releaseMs) return velocityY
    this.hold = undefined
    return Math.max(velocityY, park.cutVelocity)
  }

  pause(time: number) {
    if (this.hold) this.release(this.hold.pointerId, time)
    this.away = true
  }

  resume() {
    if (!this.closed) this.away = false
    this.lastStepAt = undefined
  }

  reset() {
    this.hold = undefined
  }

  cancel() {
    this.closed = true
    this.reset()
  }
}
