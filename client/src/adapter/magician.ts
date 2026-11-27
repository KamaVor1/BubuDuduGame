// Both sightings use the same profile, costume and scooter.
export function drawMagician() {
  const canvas = document.createElement('canvas')
  canvas.width = 224; canvas.height = 204
  const c = canvas.getContext('2d')!
  c.scale(2, 2)
  c.lineCap = 'round'; c.lineJoin = 'round'
  function patch(color: string, d: string) {
    c.fillStyle = color; c.fill(new Path2D(d))
  }
  function stroke(color: string, width: number, d: string) {
    c.strokeStyle = color; c.lineWidth = width; c.stroke(new Path2D(d))
  }
  for (const x of [17,91]) {
    c.beginPath(); c.arc(x,91,9,0,Math.PI*2); c.fillStyle='#40333d'; c.fill()
    c.beginPath(); c.arc(x,91,4,0,Math.PI*2); c.fillStyle='#e3cba7'; c.fill()
  }
  stroke('#447b79',4,'M17 89 L68 89 Q74 89 78 79 L84 50 L92 90 M76 50 L91 50')
  stroke('#393244',8,'M50 58 L41 72 L28 83 M57 58 L64 70 L62 84')
  stroke('#544344',5,'M25 85 L34 85 M59 86 L69 86')
  patch('#694973','M48 32 Q54 28 62 33 L68 58 L61 66 L41 60 L20 66 Q32 52 38 39Z')
  patch('#99729e','M57 33 L62 32 L68 51 L61 45Z')
  patch('#e5ae8c','M47 18 Q62 13 64 22 L65 25 L69 29 L65 30 Q65 37 57 37 L52 33 L48 33Z')
  patch('#513c3e','M45 21 Q52 13 61 19 L60 22 Q53 21 53 30 L49 32 Q44 28 45 21Z')
  patch('#372d40','M38 21 L47 18 L42 4 Q53 0 62 3 L62 16 L71 15 L72 19 Q55 24 38 24Z')
  patch('#a682b1','M46 15 L62 12 L62 16 L47 19Z')
  patch('#46303b','M61 24 Q63 23 63 26 Q61 27 61 24Z')
  stroke('#684573',6,'M57 38 Q66 47 78 49')
  stroke('#ebbd96',4,'M77 49 L83 50')
  patch('#e6c4ef','M50 35 L52 39 L57 39 L53 42 L54 46 L50 44 L46 46 L47 42 L44 39 L49 39Z')
  return canvas
}
