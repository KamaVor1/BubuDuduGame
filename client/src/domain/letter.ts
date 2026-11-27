export const deskWidth = 1000, deskHeight = 760, pieceWidth = 200, pieceHeight = 146
const scattered = [[512,430],[36,74],[689,60],[252,512],[748,557],[360,88],[74,310],[579,236]]
export class TornLetter {
  pieces = scattered.map(([x,y], i) => ({ x, y, group: i }))
  get complete() { return this.pieces.every(p => p.group === this.pieces[0].group) }
  move(id: number, dx: number, dy: number) {
    const group = this.pieces.filter(p => p.group === this.pieces[id].group)
    for (const p of group) {
      dx = Math.max(-p.x, Math.min(deskWidth - pieceWidth - p.x, dx))
      dy = Math.max(-p.y, Math.min(deskHeight - pieceHeight - p.y, dy))
    }
    for (const p of group) { p.x += dx; p.y += dy }
  }
  join(id: number) {
    const group = this.pieces[id].group
    let best: { dx: number; dy: number; to: number; distance: number } | undefined
    this.pieces.forEach((a, i) => this.pieces.forEach((b, j) => {
      const col = i % 4 - j % 4, row = (i >> 2) - (j >> 2)
      if (a.group !== group || b.group === group || Math.abs(col) + Math.abs(row) !== 1) return
      const dx = b.x + col * pieceWidth - a.x, dy = b.y + row * pieceHeight - a.y
      const distance = Math.hypot(dx, dy)
      if (distance <= 48 && (!best || distance < best.distance)) best = { dx, dy, to: b.group, distance }
    }))
    if (!best) return false
    for (const p of this.pieces) if (p.group === group) {
      p.x += best.dx; p.y += best.dy; p.group = best.to
    }
    this.move(id, 0, 0)
    return true
  }
}

export function cipher(latitude: string, longitude: string) {
  const x = Number(latitude.match(/\d(?=,)/)![0])
  const y = Number(longitude.match(/\d/)![0])
  return {
    latitude: latitude.replace(/\d(?=,)/, 'x'), longitude: longitude.replace(/\d/, 'y'),
    first: 3 * (x + 2) - 2 * (y - 1), second: 5 * x + y,
    check(a: number, b: number) {
      return [3 * (a + 2) - 2 * (b - 1) === this.first, a + 3*b + 2*(2*a-b) === this.second]
    },
  }
}
