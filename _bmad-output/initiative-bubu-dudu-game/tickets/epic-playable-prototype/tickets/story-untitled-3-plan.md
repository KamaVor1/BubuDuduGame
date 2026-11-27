---
title: "1.3 · Пройти вступление и самостоятельно выбрать сцену"
type: feature
ticket: 3
created: 2026-11-23
status: built
baseline_revision: NO_VCS
route: oneshot
route_source: auto
risk: low
review: quick
review_source: pinned
lenses_ran: [quick]
review_loop_iteration: 0
context:
  - AGENTS.md
  - _bmad-output/initiative-bubu-dudu-game/ux-bubu-dudu-game/EXPERIENCE.md
---

<frozen-after-approval reason="human-owned intent">

## Intent

При открытии локальной демоверсии игрок видит Бубу на кухне, две кружки, пустой стул и ленту. Каждое завершённое нажатие продвигает диалог на одну реплику. Третий вопрос остаётся на экране до отдельного нажатия «Пойдём по следам». Открывается вся настолка с шестью клетками, фишкой Бубу, концами веток, балансом и крупной развилкой. Игрок выбирает кофейню или парк в любом порядке, затем возвращается к той же развилке. Перезагрузка начинает вступление заново.

</frozen-after-approval>

## Code Map

- В `client/index.html` уже есть список из шести клеток и две кнопки входа. Добавить кухонную сцену, реплики и переход. Будущие находки сохранить скрытыми, показать пунктирные ветки и баланс. Сохранить возможность увеличивать текст и пользоваться обычной прокруткой.
- В `client/src/adapter/shell.ts` класс GameShell подключает обе сцены и возвращает фокус выбранному входу. Добавить перелистывание, изменение выражения Бубу и переход на поле. Оставить запуск Phaser привязанным к входу в мини-игру.
- Стили карточек, цветов и крупного управления в `client/src/adapter/style.css` использовать также для вступления. Реплики взять из описания игры, для демоверсии использовать поздравление без домашнего прозвища.

## Implementation Notes

Локальное изменение HTML-оболочки, её стилей и обработки диалога. Существующие маршруты входа и выхода уже работают.

Реплики находятся в HTML. Нативные кнопки перелистывают их и переводят фокус на поле. Кухонная сцена и три выражения Бубу сохранены в `client/src/assets/kitchen.jpg` и `client/src/assets/bubu-faces.jpg` (144 КБ вместе). Для демо выбрано нейтральное поздравление «С днём рождения!».

Промпты для встроенного ImageGen:

> Warm paper-cut storybook illustration for a birthday board game, landscape 3:2. A sunlit home kitchen, small wooden table set with exactly two ceramic mugs, one empty wooden chair set back on the right, a long berry-red ribbon trails across the tabletop and out the door. On the left a small cute round white panda Bubu with cocoa-black ears and eye patches peeks over the table, looking toward the empty chair. Handmade gouache, muted pistachio, oat cream and raspberry, colored pencil outlines, cozy quiet morning, tactile paper shadows. No writing, panels, borders or other characters.

> Create one landscape sprite strip for the speaker portrait in this game. Exactly 3 equal-width square panels in one horizontal row (canvas aspect 3:1), no dividers, lettering or margins. Same small white panda Bubu from the kitchen illustration, each face centered at x=1/6, 1/2 and 5/6, same size and eye level, head and ears clearly visible, simple solid warm-cream background. First face greets the player with a bright friendly smile, second face has eyes closed laughing at a funny memory, third tilts brows in a curious question. Matte paper-cut gouache, cocoa eye patches and ears, soft rosy cheeks, readable when displayed 55 pixels across. Faces only, no kitchen or props.

## Plan Change Log

## Review Triage Log

- Средний, исправлено. Стиль зелёной метки перекрывал портрет Бубу на кухне. Уточнён селектор, итоговый фон клетки проверен в Chrome.
- Низкий, исправлено. Удержание Enter могло перелистывать реплики и открыть настолку. Автоповтор подавлен во вступлении. В браузере проверено отдельное нажатие после последнего вопроса.

## Verification

В клиенте выполнить `npm test` и `npm run build`, в корне — `make build`. В Chrome пройти три реплики мышью и касаниями, проверить отдельный переход на поле, оба порядка выбора сцен, возврат к развилке, шесть клеток, четыре боковые ветки и сброс при обновлении. Проверить компоновку в портретном и невысоком окнах и при увеличении текста.

Результат: восемь клиентских тестов и обе сборки прошли. Браузерный прогон по локальному HTTP подтвердил оба порядка выбора, возврат фокуса, смену портрета и новое вступление при обновлении. При 980×560, 390×780 и 320×480 обе кнопки выбора видны одновременно. При увеличенном вдвое тексте в окне 320×480 хватает вертикальной прокрутки. Физический телефон и запуск из Telegram остаются для отдельного плейтеста.
