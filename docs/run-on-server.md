# Как запустить игру на сервере

Этот вариант рассчитан на **Ubuntu Server 24.04 LTS с systemd**, доступ по SSH и пользователя с правом `sudo`. Соберите игру на компьютере, затем перенесите два архива на сервер. Nginx будет отдавать игру по HTTP на порту 80, а служба systemd — запускать API после перезагрузки. По обычному HTTP финал работает при наличии сети.

## 1. Соберите два архива на компьютере

Подготовьте Git, JDK 21, Node.js 22.18 или новее и копию репозитория, как описано в [инструкции для локального запуска](run-locally.md). В корне проекта выполните команды в PowerShell.

```powershell
.\gradlew.bat distTar
npm.cmd --prefix client ci --include=dev
npm.cmd --prefix client run build
tar -czf build/bubu-client.tar.gz -C client/dist .
```

На macOS и Linux замените `.\gradlew.bat` на `./gradlew`, а `npm.cmd` на `npm`. Серверный архив появится в `build/distributions/`, клиентский — в `build/bubu-client.tar.gz`.

## 2. Передайте архивы и подключитесь к серверу

Замените `ubuntu` на своего пользователя, а `203.0.113.10` — на публичный IP сервера во всех примерах. В терминале компьютера с клиентом OpenSSH выполните команды из корня проекта. В Windows команды `scp` и `ssh` также доступны в Git Bash.

```sh
scp build/distributions/BubuDuduGame-0.1.0-SNAPSHOT.tar build/bubu-client.tar.gz ubuntu@203.0.113.10:
ssh ubuntu@203.0.113.10
```

Все дальнейшие команды выполняйте **на сервере**. В сетевых правилах хостинга разрешите входящий TCP-порт 80 для игроков и сохраните свой доступ по SSH. Порты API 8080 и 8085 оставьте закрытыми для внешних подключений. Если на сервере уже включён UFW, разрешите HTTP также командой `sudo ufw allow 80/tcp`.

## 3. Установите Java и Nginx, распакуйте игру

```sh
sudo apt-get update
sudo apt-get install -y openjdk-21-jre-headless nginx curl
java -version
sudo install -d -m 0755 /opt/bubu-dudu /var/www/bubu-dudu
sudo tar -xf ~/BubuDuduGame-0.1.0-SNAPSHOT.tar -C /opt/bubu-dudu --strip-components=1
sudo chmod 755 /opt/bubu-dudu/bin/BubuDuduGame
sudo tar -xzf ~/bubu-client.tar.gz -C /var/www/bubu-dudu
sudo chmod -R a+rX /var/www/bubu-dudu
```

Проверьте, что `java -version` показывает версию 21. Файлы клиента теперь лежат в `/var/www/bubu-dudu/`, а серверный скрипт запуска — в `/opt/bubu-dudu/bin/`.

## 4. Запустите API как службу

Скопируйте блок целиком. systemd выделит службе отдельного пользователя и постоянный каталог `/var/lib/bubu-dudu/` для сохранений.

```sh
sudo tee /etc/systemd/system/bubu-dudu.service >/dev/null <<'EOF'
[Unit]
Description=BubuDuduGame API
After=network.target

[Service]
DynamicUser=yes
StateDirectory=bubu-dudu
WorkingDirectory=/opt/bubu-dudu
Environment=JOURNEY_DATA_DIR=/var/lib/bubu-dudu
ExecStart=/opt/bubu-dudu/bin/BubuDuduGame
Restart=on-failure
RestartSec=3

[Install]
WantedBy=multi-user.target
EOF

sudo systemctl daemon-reload
sudo systemctl enable --now bubu-dudu
curl --retry 10 --retry-connrefused --retry-delay 1 -fsS http://127.0.0.1:8080/test
```

Ожидаемый ответ — `ok`. Если служба не запустилась, посмотрите причину командой `sudo journalctl -u bubu-dudu -n 50 --no-pager`.

## 5. Настройте Nginx

В строке `server_name` подставьте IP, по которому игрок откроет сайт. Nginx отправит запросы к сохранениям на API и отдаст остальные файлы из каталога клиента.

```sh
sudo tee /etc/nginx/sites-available/bubu-dudu >/dev/null <<'EOF'
server {
    listen 80;
    server_name 203.0.113.10;
    root /var/www/bubu-dudu;
    index index.html;

    location /api/journeys/ {
        proxy_pass http://127.0.0.1:8080;
    }

    location / {
        try_files $uri $uri/ =404;
    }
}
EOF

sudo ln -sfn /etc/nginx/sites-available/bubu-dudu /etc/nginx/sites-enabled/bubu-dudu
sudo nginx -t && sudo systemctl enable --now nginx && sudo systemctl reload nginx
```

## 6. Откройте игру и проверьте сохранение

1. На телефоне или компьютере откройте `http://203.0.113.10/` со своим IP. Должна появиться карта игры. Сохраните полный адрес с `?journey=…`.
2. Пройдите первое испытание и убедитесь, что находка появилась в рюкзаке. Перезагрузите страницу по той же ссылке и проверьте рюкзак ещё раз. Если статика открылась, но игра не загружает прогресс, проверьте `curl -i http://203.0.113.10/api/journeys/ВАШ_UUID`, подставив значение из ссылки. Ожидаются статус 200 и JSON.
3. Для отдельного прохождения создайте новый идентификатор командой `cat /proc/sys/kernel/random/uuid` на сервере и подставьте его в `http://203.0.113.10/?journey=НОВЫЙ_UUID`. У каждой такой ссылки свой прогресс.

При резервном копировании сохраняйте каталог `/var/lib/bubu-dudu/`. При обновлении игры заново соберите и передайте оба архива, повторите распаковку из шага 3 и выполните `sudo systemctl restart bubu-dudu`. Ссылки игроков продолжат использовать сохранения из того же каталога.
