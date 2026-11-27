const rooms = {
  yard: ['У дома Бубу и Дуду', 'Постучать', 'За дверью слышны шаги.'],
  kitchen: ['Дом Бубу и Дуду', 'Осмотреть стол', 'Дуду пил чай вот здесь. Видишь уголок бумаги под блюдцем?'],
  cafe: ['Кондитерская', 'Разобрать ингредиенты', 'Здравствуйте! Дуду заходил к вам за «Графскими развалинами»? Вы видели, куда он пошёл?'],
  photo: ['Фотобудка', 'Подойти к камере', 'Кто-то порвал последний снимок. Соберём его и посмотрим, кто стоял рядом с Дуду?'],
  kiosk: ['Музыкальный киоск', 'К клавишам', 'Вот где Дуду сочинял песню для именинницы! Послушаем и попробуем сыграть следом.'],
  park: ['У пруда', 'На тропу', 'Вижу цилиндр за деревьями! Фокусник держит Дуду на руках. Дуду бросает нам ленты — по ним и побежим.'],
  workshop: ['Мастерская', 'Осмотреть защёлку', 'Вот и моя мастерская. Ой, пропуск дома остался! Хорошо, что на двери есть запасная защёлка. Поможешь её открыть?'],
  baking: ['Пекарня', 'Взять формочку', 'Сердечко как раз по размеру! Прижмём формочку, а потом нарисуем узор глазурью.'],
  capsules: ['Фотокапсулы', 'Подойти к автомату', 'Три капсулы, а выбрать можно одну. Заглянем в автомат?'],
  cinema: ['Домашний кинотеатр', 'К проектору', 'Плёнка уже заправлена. Подойдём к проектору и узнаем, что снял Дуду.'],
  post: ['Почта', 'Взять письмо', 'На конверте наши имена! Посмотрим, что Дуду прислал.'],
} as const
export type Room = keyof typeof rooms

type Exchange = readonly [question: string, reply: string]
const questions: Partial<Record<Room, readonly [Exchange, Exchange]>> = {
  kitchen: [
    ['Когда ты видела его в последний раз?', 'Утром. Он выглянул из кухни весь в сахарной пудре и попросил не заглядывать под крышку. Я обещала. Теперь жалею, что хотя бы не обняла его.'],
    ['Это его почерк?', 'Дуду пишет круглые буквы и ставит сердечки вместо точек. А видишь на уголке под блюдцем звезду? Так он никогда не подписывался. Давай достанем листок.'],
  ],
  cafe: [
    ['Что случилось у двери?', 'Дуду нёс коробку обеими лапами. Дзынь-дзынь! Мужчина в цилиндре задел полку. Я ловлю банку с ванилью, оборачиваюсь — дверь качается, Дуду нигде нет.'],
    ['Показать записку со звездой', 'Дай-ка поближе… Я такую звезду видел на рукаве у мужчины! Он нагнулся к моим ящикам, будто шнурок завязать. А ботинки-то у него были без шнурков. Посмотрим, что он туда сунул?'],
  ],
  photo: [
    ['Почему снимок разорван?', 'По краям ровная белая рамочка. А вот посередине бумага пушится. Кто-то разорвал уже готовый снимок. Давай посмотрим, что так хотелось спрятать.'],
    ['Что будем искать на снимке?', 'Кондитер запомнил цилиндр и звезду. Дуду я узнаю даже по одному уху, а ты приглядись к тем, кто попал в кадр рядом с ним.'],
  ],
  kiosk: [
    ['Он часто здесь играл?', 'Однажды разучивал песенку и каждый раз сбивался на одном месте. А в день моего рождения сыграл без ошибки. Кажется, я узнаю первые ноты…'],
    ['Послушать, что за окном', 'Тише… С улицы донеслись два коротких звонка. Совсем как рассказывал кондитер. Я погляжу в окно, а ты пока попробуй сыграть то, что оставил Дуду.'],
  ],
  park: [
    ['Дуду нас заметил?', 'Смотри на его лапку. Он оглянулся и отпустил ленточку точно перед нами. Заметил! Теперь даже за поворотом мы будем знать, куда бежать.'],
    ['Как его не потерять?', 'Смотри на берег впереди. Через узкое место перепрыгнем, у широкого ищи мостик. А если потеряем самокат из виду, подберём ленту: она покажет дорогу.'],
  ],
  workshop: [
    ['Зачем нам твой верстак?', 'На моём столе даже самый маленький клочок не потеряется. Соберём всю звезду, перевернём лист и узнаем, что фокусник написал на обороте.'],
    ['А если шифр слишком хитрый?', 'Тогда возьмём карандаш. Ты предложишь две цифры, а я подставлю их в обе строчки. Даже если сойдётся только одна, мы уже будем знать, где искать ошибку.'],
  ],
}

export function mountLocationRoom() {
  const el = (id: string) => document.getElementById(id)!
  const room = el('location-room'), field = el('field'), object = el('room-object')
  const panel = el('room-dialogue')
  let entry = ''
  let activate: (() => void) | undefined
  let onBack: (() => void) | undefined
  let knock: ReturnType<typeof setTimeout> | undefined
  function close() {
    clearTimeout(knock)
    activate = undefined
    room.hidden = true
    field.hidden = false
  }
  el('room-back').addEventListener('click', () => {
    close()
    onBack?.()
    el(entry).focus()
  })
  const answers = [el('baker-answer'), el('room-question')]
  let placeInView: Room = 'yard'
  answers.forEach((answer, index) => answer.addEventListener('click', () => {
    const exchange = questions[placeInView]?.[index]
    if (!activate || answer.hidden || !exchange) return
    answer.hidden = true
    const baker = placeInView === 'cafe'
    room.setAttribute('data-speaker', baker ? 'baker' : 'bubu')
    el('room-speaker').textContent = baker ? 'Кондитер' : 'Бубу'
    el('room-line').textContent = exchange[1]
    object.hidden = false
    const nextFocus = answers.find(button => !button.hidden) ?? object
    nextFocus.focus({ preventScroll: true })
  }))
  object.addEventListener('click', () => {
    const next = activate
    if (!next) return
    activate = undefined
    if (entry === 'arrive-home') {
      object.hidden = true
      panel.hidden = false
      el('room-line').textContent = 'Уже бегу!'
      panel.focus()
      room.setAttribute('data-knock', 'answered')
      knock = setTimeout(() => { close(); next() }, 1500)
    } else {
      close()
      next()
    }
  })
  return {
    show(place: Room, trigger: string, next: () => void, back?: () => void) {
      const [title, label, line] = rooms[place]
      const revisit = trigger.startsWith('read-') || trigger === 'kitchen-memory'
      entry = trigger
      placeInView = place
      activate = next
      onBack = back
      room.setAttribute('data-place', place)
      room.removeAttribute('data-knock')
      room.setAttribute('data-speaker', 'bubu')
      room.setAttribute('data-revisit', String(revisit))
      el('room-title').textContent = title
      el('object-label').textContent = revisit ? 'Посмотреть находку' : label
      el('room-speaker').textContent = 'Бубу'
      el('room-line').textContent = revisit ? 'Наша находка всё ещё здесь. Посмотрим ещё раз?' : line
      panel.hidden = place === 'yard'
      field.hidden = true
      room.hidden = false
      answers.forEach((answer, index) => {
        const exchange = questions[place]?.[index]
        answer.hidden = revisit || !exchange
        answer.textContent = exchange?.[0] ?? ''
      })
      object.hidden = place === 'cafe' && !revisit
      const initialFocus = object.hidden ? answers[0] : object
      initialFocus.focus()
    },
  }
}
