# Соглашения BubuDuduGame

## Работа с `_bmad/`

- В рамках текущей задачи читай, ищи и редактируй файлы в `_bmad/` в песочнице без отдельного подтверждения.
- Python-скрипты из `_bmad/`, включая новые, запускай из корня проекта с кэшем в `build/bmad-uv-cache`. Например, `uv run --cache-dir build/bmad-uv-cache _bmad/method/scripts/tickets.py --help`.

## Сборка и обновление OpenAPI

- Запускай команды [Makefile](Makefile) из корня проекта. `make build` собирает приложение по сохранённому OpenAPI-контракту и прогоняет тесты.
- Описывай модели и HTTP-операции в файлах TypeSpec (`.tsp`) в каталоге `openapi/`. Точка входа — [openapi/main.tsp](openapi/main.tsp).
- Когда изменения контракта готовы, запусти `make openapi`. Команда форматирует файлы TypeSpec и генерирует [openapi.yaml](src/main/resources/openapi/openapi.yaml). Затем запусти `make build`, чтобы проверить приложение с обновлённым контрактом. Обычная сборка сама по себе YAML не обновляет.

## Имена и описания тестов

- Называй тестовые методы в camelCase без обратных кавычек, например `getTestReturnsOk`.
- Добавляй к каждому тесту `@Description` на русском. Опиши проверяемое поведение и ожидаемый результат.

## Интеграционные тесты HTTP-контроллеров

- Наследуй тестовый класс от `BaseApplicationTest`. База отвечает за запуск `HttpServer` из графа `Application` и загрузку `application-test.conf`.
- Отправляй реальные HTTP-запросы через RestAssured. Базовый адрес и вызов `given()` держи в общей настройке. В самом тесте указывай метод и относительный путь, например `request().get("/test")`.
- Проверяй HTTP-статус через `.then().statusCode(...)`. Для текстового ответа извлекай тело как строку в `actual`, задавай ожидаемую строку в `expected` и сравнивай через JUnit `assertEquals(expected, actual)`.

Образец — [TestControllerIntegrationTest](src/test/kotlin/dev/bubududugame/TestControllerIntegrationTest.kt).
