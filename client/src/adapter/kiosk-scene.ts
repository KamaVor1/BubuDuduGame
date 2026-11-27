import { KioskAttempt, melodies } from '../domain/kiosk.ts'

export function mountKiosk(scene: HTMLElement, complete: () => void) {
  const attempt = new KioskAttempt()
  const listeners = new AbortController()
  const keys = Array.from(scene.querySelectorAll<HTMLButtonElement>('[data-key]'))
  const repeat = scene.querySelector<HTMLButtonElement>('#kiosk-repeat')!
  const sound = scene.querySelector<HTMLButtonElement>('#kiosk-sound')!
  const phase = scene.querySelector<HTMLElement>('#kiosk-phase')!
  const round = scene.querySelector<HTMLElement>('#kiosk-round')!
  let context: AudioContext | undefined
  let timer: ReturnType<typeof setTimeout>
  let flashTimer: ReturnType<typeof setTimeout>

  function clearFlash() { keys.forEach(button => button.classList.remove('lit')) }
  function flash(index: number) {
    clearTimeout(flashTimer)
    clearFlash()
    keys[index].classList.add('lit')
    flashTimer = setTimeout(() => {
      clearFlash()
      if (attempt.phase === 'complete') complete()
    }, 370)
    if (!context || context.state !== 'running') return
    const oscillator = context.createOscillator()
    const volume = context.createGain()
    oscillator.frequency.value = [262, 330, 392, 523][index]
    volume.gain.setValueAtTime(0.14, context.currentTime)
    volume.gain.exponentialRampToValueAtTime(0.001, context.currentTime + 0.32)
    oscillator.connect(volume).connect(context.destination)
    oscillator.onended = () => { oscillator.disconnect(); volume.disconnect() }
    oscillator.start()
    oscillator.stop(context.currentTime + 0.33)
  }

  function controls() {
    const disabled = attempt.phase !== 'input'
    keys.forEach(button => { button.disabled = disabled })
    repeat.disabled = disabled
  }

  function show() {
    round.textContent = ['Вступление', 'Первый куплет', 'Припев', 'Второй куплет', 'Финал песни'][attempt.round] + ' · ' + (attempt.round + 1) + ' из ' + melodies.length
    phase.textContent = 'Смотри, какие клавиши загораются.'
    controls()
    let index = 0
    function step() {
      if (attempt.phase !== 'showing') return
      if (index < attempt.melody.length) {
        flash(attempt.melody[index++])
        timer = setTimeout(step, 650)
      } else {
        attempt.endSample()
        controls()
        phase.textContent = 'Твой ход. Повтори мелодию.'
      }
    }
    timer = setTimeout(step, 600)
  }

  sound.setAttribute('aria-pressed', 'false')
  sound.textContent = 'Включить звук'
  sound.onclick = () => {
    if (context) {
      void context.close()
      context = undefined
    } else {
      context = new AudioContext()
      void context.resume()
    }
    sound.setAttribute('aria-pressed', String(!!context))
    sound.textContent = context ? 'Выключить звук' : 'Включить звук'
  }
  repeat.addEventListener('click', () => { if (attempt.replay()) show() }, { signal: listeners.signal })
  keys.forEach((key, index) => key.addEventListener('click', () => {
    const result = attempt.press(index)
    if (!result) return
    flash(index)
    if (attempt.phase === 'complete') {
      controls()
    } else if (attempt.phase === 'showing') show()
    else phase.textContent = result === 'mistake' ? 'Попробуй с начала этого раунда.' :
      'Верно! ' + attempt.position + ' из ' + attempt.melody.length + '.'
  }, { signal: listeners.signal }))
  show()
  return { close() {
    attempt.close()
    listeners.abort()
    clearTimeout(timer)
    clearTimeout(flashTimer)
    clearFlash()
    sound.onclick = null
    if (context) void context.close()
  } }
}

export function mountClue(card: HTMLElement, clue: { label: string; transcript: string; recording: string }) {
  const audio = card.querySelector<HTMLAudioElement>('#clue-audio')!
  const play = card.querySelector<HTMLButtonElement>('#play-clue')!
  const message = card.querySelector<HTMLElement>('#clue-message')!
  let closed = false
  card.querySelector<HTMLElement>('#clue-text')!.textContent = clue.transcript
  card.querySelector<HTMLElement>('#clue-label')!.textContent = clue.label
  audio.src = clue.recording
  message.textContent = ''
  play.onclick = () => {
    message.textContent = ''
    audio.currentTime = 0
    void audio.play().catch(() => {
      if (!closed) message.textContent = 'Запись не открылась. Попробуй ещё раз.'
    })
  }
  return { close() { closed = true; play.onclick = null; audio.pause(); audio.currentTime = 0 } }
}
