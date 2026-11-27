// Animate the ink only. The complete line stays in the document for layout and speech readers.
(() => {
  const lines = '.novel-dialogue p, #town-line, #fork-line, .reunion .spoken'
  const reduced = matchMedia('(prefers-reduced-motion: reduce)')
  const ink = typeof Highlight === 'function' && window.CSS?.highlights ? new Highlight() : null
  if (ink) CSS.highlights.set('dialogue-unread', ink)
  const visible = new Map()
  const printing = new Map()
  let frame = 0
  const style = document.createElement('style')
  style.textContent = `
    ::highlight(dialogue-unread) { color:transparent; text-shadow:none; }
    [data-printing] { cursor:pointer; }
    [data-printing][data-shown] { position:relative; color:transparent !important; text-shadow:none; }
    [data-printing][data-shown]::after { content:attr(data-shown); position:absolute; inset:0; color:var(--spoken-color); pointer-events:none; }
  `
  document.head.append(style)

  function reveal(line) {
    const job = printing.get(line)
    if (!job) return
    if (job.range) ink.delete(job.range)
    line.removeAttribute('data-printing')
    line.removeAttribute('data-shown')
    line.style.removeProperty('--spoken-color')
    line.removeAttribute('tabindex')
    printing.delete(line)
  }

  function tick(now) {
    for (const [line, job] of printing) {
      const count = Math.max(0, Math.floor((now - job.start) / 21))
      if (count >= job.offsets.length) { reveal(line); continue }
      const offset = job.offsets[count]
      if (job.range) job.range.setStart(job.node, offset)
      else line.dataset.shown = job.node.data.slice(0, offset)
    }
    frame = printing.size ? requestAnimationFrame(tick) : 0
  }

  function refresh(line) {
    const node = line.firstChild
    if (!node || node.nodeType !== Node.TEXT_NODE || !node.length || !line.getClientRects().length) {
      reveal(line)
      visible.delete(line)
      return
    }
    if (visible.get(line) === node.data && (!printing.has(line) || printing.get(line).node === node)) return
    visible.set(line, node.data)
    reveal(line)
    if (reduced.matches) return
    const range = ink && document.createRange()
    if (range) {
      range.selectNodeContents(node)
      ink.add(range)
    } else {
      line.style.setProperty('--spoken-color', getComputedStyle(line).color)
      line.dataset.shown = ''
    }
    let offset = 0
    const offsets = Array.from(node.data, character => (offset += character.length))
    line.dataset.printing = ''
    line.tabIndex = 0
    printing.set(line, { node, range, offsets, start: performance.now() })
    if (!frame) frame = requestAnimationFrame(tick)
  }

  const root = document.querySelector('main')
  function scan(element) {
    if (element.matches(lines)) refresh(element)
    element.querySelectorAll(lines).forEach(refresh)
  }
  const changes = new MutationObserver(records => {
    for (const record of records) {
      if (record.type === 'attributes') scan(record.target)
      else {
        const parent = record.target.nodeType === Node.TEXT_NODE ? record.target.parentElement : record.target
        if (parent?.matches(lines)) refresh(parent)
        for (const child of record.addedNodes) if (child.nodeType === Node.ELEMENT_NODE) scan(child)
      }
    }
  })
  changes.observe(root, { subtree:true, attributes:true, attributeFilter:['hidden','data-arrival'], childList:true, characterData:true })
  scan(root)
  function skip(event) {
    const line = event.target.closest('[data-printing]')
    if (line) { event.preventDefault(); reveal(line) }
  }
  root.addEventListener('click', skip)
  root.addEventListener('keydown', event => { if (event.key === 'Enter' || event.key === ' ') skip(event) })
  reduced.addEventListener('change', () => { if (reduced.matches) for (const line of printing.keys()) reveal(line) })
})()
