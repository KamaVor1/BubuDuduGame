# Проверка версий и запуска

Версии Kotlin 1.9.25, Kora 1.2.22 и JDK 21 совпадают с настройками проекта. В сборке указан Undertow, а TypeSpec описывает одну ручку `GET /test`. [Gradle](../../../../build.gradle.kts) · [Версия Kora](../../../../gradle.properties) · [Контракт](../../../../openapi/main.tsp)

Релиз Phaser 4.2.1 опубликован. В манифесте официального шаблона версии 1.4.0 записаны Phaser 4.0.0, TypeScript ~5.7.2 и Vite ^6.3.1. **Уточнение для первого запуска:** после копирования стартера один раз выполнить `npm install --save-exact phaser@4.2.1`, сохранить изменения манифеста и lock-файла, затем провести чистую установку и сборку. Иначе чистая установка воспроизведёт исходный выбор стартера. [Релиз Phaser](https://phaser.io/download/release/v4.2.1) · [Манифест стартера](https://raw.githubusercontent.com/phaserjs/template-vite-ts/main/package.json)

Статическую раздачу результата Vite по HTTPS поддерживает предложенная схема. При первом показе на целевом Android остаётся проверить отрисовку обеих сцен, загрузку ресурсов по публичному адресу и задержку первого действия. [Публикация Vite](https://vite.dev/guide/static-deploy.html) · [HTTPS в Caddy](https://caddyserver.com/docs/quick-starts/https)
