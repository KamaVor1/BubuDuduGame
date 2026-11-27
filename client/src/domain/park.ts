export const park = {
  width: 448,
  height: 280,
  groundY: 212,
  gateX: 40,
  markX: 192,
  puddleStart: 207,
  puddleEnd: 251,
  finishX: 13440,
  bodyWidth: 18,
  speed: 128,
  gravity: 900,
  fps: 60,
  launchVelocity: -402,
  cutVelocity: -238,
}

export const parkHelp = { fallsBeforeOffer: 2, landingExtension: 20 }
export const scooterCrossing = { start: 2205, end: 2270, bench: 2050 }
export const benches = [1320, scooterCrossing.bench, 2780, 3980, 5380, 6480, 7600, 8670, 9750, 10940, 12160]
export const gaps = [
  { start: park.puddleStart, end: park.puddleEnd },
  { start: 1510, end: 1558 },
  { start: 4210, end: 4264 },
  { start: 5600, end: 5680 },
  { start: 6690, end: 6756 },
  { start: 7820, end: 7905 },
  { start: 8880, end: 8930 },
  { start: 9970, end: 10051 },
  { start: 11150, end: 11210 },
  { start: 12370, end: 12459 },
]
export const upperPath = { mark: 3008, start: 3050, end: 3330, y: 151, photoX: 3170 }
// Keep the approach and landing clear for each required jump and the photo route.
const crossings = [...gaps, scooterCrossing, { start: upperPath.mark, end: upperPath.end }]
export function clearRun(left: number, right: number) {
  return crossings.every(({ start, end }) => right < start - 122 || left > end + 65)
}

export type RibbonTrail = { x: number; low: boolean; heights: number[] }
export const ribbonTrails: RibbonTrail[] = []
for (let x = 450; x < park.finishX - 150; x += 265) {
  if (!clearRun(x - 40, x + 70)) continue
  const low = ribbonTrails.length % 2 === 1
  ribbonTrails.push({ x, low, heights: low ? [13, 13, 13] : [65, 90, 70] })
}

export const worldWidth = park.finishX + 180
export const banks = gaps.map((gap, i) => [i ? gaps[i - 1].end : 0, gap.start])
banks.push([gaps[gaps.length - 1].end, worldWidth])
