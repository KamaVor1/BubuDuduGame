export const melodies = [[0, 2, 1], [3, 1, 0, 2], [1, 2, 1, 0, 3], [0, 1, 3, 2, 1, 0], [0, 2, 1, 3, 2, 1, 0]] as const

export class KioskAttempt {
  round = 0
  position = 0
  phase: 'showing' | 'input' | 'complete' | 'closed' = 'showing'
  get melody() { return melodies[this.round] }

  replay() {
    if (this.phase !== 'input') return false
    this.position = 0
    this.phase = 'showing'
    return true
  }

  endSample() {
    if (this.phase === 'showing') this.phase = 'input'
  }

  press(key: number) {
    if (this.phase !== 'input') return
    if (key !== this.melody[this.position]) {
      this.position = 0
      return 'mistake'
    }
    this.position++
    if (this.position === this.melody.length) {
      if (this.round === melodies.length - 1) this.phase = 'complete'
      else {
        this.round++
        this.position = 0
        this.phase = 'showing'
      }
    }
    return 'correct'
  }

  close() { this.phase = 'closed' }
}
