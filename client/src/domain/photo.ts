export const photoColumns = 5
export const photoRows = 4
export class PhotoPuzzle {
  private readonly order = Array.from({ length: photoColumns * photoRows }, (_, i) => i)
  selected: number | null = null

  constructor(random = Math.random) {
    // Sattolo's shuffle puts every fragment in a different position.
    for (let end = this.order.length - 1; end > 0; end--) {
      this.swap(end, Math.floor(random() * end))
    }
  }

  get pieces(): readonly number[] { return this.order }
  get solved() { return this.order.every((piece, position) => piece === position) }

  choose(position: number) {
    if (this.solved || !Number.isInteger(position) || position < 0 || position >= this.order.length) return
    if (this.selected === null) {
      this.selected = position
      return
    }
    this.swap(this.selected, position)
    this.selected = null
  }

  private swap(a: number, b: number) {
    const piece = this.order[a]
    this.order[a] = this.order[b]
    this.order[b] = piece
  }
}

export class PhotoInspection {
  hintLevel = 0
  ticketVisible = false
  found = false
  private readonly region: PhotoSet['dudu']

  constructor(region: PhotoSet['dudu']) { this.region = region }

  inspect(x: number, y: number) {
    const r = this.region
    this.ticketVisible = this.hintLevel === 2 || (x >= r.x && x <= r.x + r.width && y >= r.y && y <= r.y + r.height)
  }

  hint() {
    this.hintLevel = Math.min(2, this.hintLevel + 1)
    if (this.hintLevel === 2) this.ticketVisible = true
  }

  take() { if (this.ticketVisible) this.found = true }
}

export interface PhotoSet {
  image: string
  description: string
  // Fractions of the full image, measured from the top-left corner.
  dudu: { x: number; y: number; width: number; height: number }
}
