# Подготовка сервера Oracle

Файлы в этом каталоге подготовлены для будущей ARM-VM с Ubuntu 24.04. На реальном сервере они ещё не проверялись. Вход администратора через Google реализован; для сервера нужно создать отдельный OAuth-клиент в Google Cloud и вручную проверить двухфакторную защиту разрешённого аккаунта. До проверки реального входа и остальных условий публичного запуска сервер подходит для проверки этапа 0, но не для публичного запуска.

## 1. Пакеты

Установить Node.js 22, PostgreSQL с PostGIS, Caddy и rclone:

```bash
sudo apt update
sudo apt install -y git curl caddy rclone postgresql postgresql-contrib postgresql-16-postgis-3
curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash -
sudo apt install -y nodejs
node -v
```

Версия Node.js должна быть не ниже 22.12.

## 2. Пользователь и каталоги

```bash
sudo useradd --system --home /srv/cwb --shell /usr/sbin/nologin cwb
sudo mkdir -p /srv/cwb /var/lib/cwb/photos /var/lib/cwb/backups /etc/cwb
sudo chown -R cwb:cwb /srv/cwb /var/lib/cwb
sudo chmod 750 /etc/cwb
```

Склонировать проект в `/srv/cwb` и собрать его от имени пользователя `cwb`. Затем установить зависимости и собрать production-версию:

```bash
cd /srv/cwb
sudo -u cwb npm ci
sudo -u cwb npm run build
```

## 3. База и журнал

Создать пользователя и базу PostgreSQL, включить PostGIS:

```bash
sudo -u postgres psql -c "CREATE USER cwb WITH PASSWORD 'change-me';"
sudo -u postgres psql -c "CREATE DATABASE cwb OWNER cwb;"
sudo -u postgres psql -d cwb -c "CREATE EXTENSION IF NOT EXISTS postgis;"
```

После заполнения `/etc/cwb/cwb.env` применить миграции:

```bash
cd /srv/cwb
sudo -u cwb npm run db:migrate
```

Для новой пустой базы создать пустой файл журнала от имени `cwb`:

```bash
sudo -u cwb install -m 600 /dev/null /var/lib/cwb/recovery-journal.jsonl
```

В production приложение не создаёт журнал само. Если журнал был утерян или сервер восстанавливается из копии, использовать `npm run restore` по инструкции в [README.md](../README.md).

## 4. Настройки

Скопировать пример и заполнить секреты:

```bash
sudo cp /srv/cwb/deploy/cwb.env.example /etc/cwb/cwb.env
sudo chown root:cwb /etc/cwb/cwb.env
sudo chmod 640 /etc/cwb/cwb.env
sudo -u cwb ln -s /etc/cwb/cwb.env /srv/cwb/.env.local
```

- `DATABASE_URL` — адрес локальной базы с придуманным паролем.
- `APP_URL` — публичный HTTPS-адрес сайта; из него строятся ссылки в письмах, `Message-ID` и адрес возврата после входа администратора через Google.
- `SMTP_*` и `MAIL_FROM` — данные отдельного Gmail-ящика и пароль приложения. Для Gmail: `SMTP_HOST=smtp.gmail.com`, `SMTP_PORT=465`. Без этих настроек worker в production оставляет письма в очереди и не отмечает их отправленными.
- `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `ADMIN_EMAILS`, `ADMIN_SESSION_SECRET` — вход администратора через Google. В Google Cloud создайте OAuth-клиент типа «Веб-приложение» и укажите разрешённый URI перенаправления `https://cwb-kielce.duckdns.org/admin/login/google/callback` с вашим `APP_URL`. В `ADMIN_EMAILS` перечислите разрешённые адреса Google через запятую; для каждого аккаунта вручную включите и проверьте двухфакторную защиту — приложение второй шаг входа не проверяет. `ADMIN_SESSION_SECRET` — случайное значение не короче 32 символов, например из `openssl rand -hex 32`; им подписываются сессии администратора. Список разрешённых аккаунтов проверяется на каждом защищённом запросе. Локальный пароль в production не действует.
- `RECOVERY_HASH_SECRET` и `REPORT_RATE_SECRET` — разные случайные значения по 32 байта, например из `openssl rand -hex 32`. Их нужно сохранить вне сервера: без `RECOVERY_HASH_SECRET` восстановленные блокировки и удаления не сопоставятся с прежними.
- `RECOVERY_REMOTES` — имя удалённого хранилища `rclone`, бакет и путь через запятую в формате JSON-массива.
- `BACKUP_REMOTE` — тот же бакет для ежедневных копий.
- `TELEGRAM_*` — данные бота и публичный HTTPS-адрес.

Настроить `rclone` от имени `cwb`:

```bash
sudo -u cwb -H rclone config
```

Создать подключение с именем `b2`, выбрать Backblaze B2 и указать ключ только к нужному бакету. Проверить запись и чтение файла.

## 5. Автозапуск

Установить службы и включить их:

```bash
sudo cp /srv/cwb/deploy/cwb-web.service \
  /srv/cwb/deploy/cwb-worker.service \
  /srv/cwb/deploy/cwb-recovery-sync.service \
  /srv/cwb/deploy/cwb-backup.service \
  /srv/cwb/deploy/cwb-backup.timer /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now cwb-web cwb-worker cwb-recovery-sync cwb-backup.timer
```

Просмотр состояния и журналов:

```bash
systemctl status cwb-web cwb-worker cwb-recovery-sync cwb-backup.timer
journalctl -u cwb-web -u cwb-worker -u cwb-recovery-sync -f
```

Службы работают от пользователя `cwb` и читают `/etc/cwb/cwb.env`. Веб-приложение слушает только `127.0.0.1:3000` и наружу не открывается.

## 6. HTTPS

Заменить в `deploy/Caddyfile` адрес DuckDNS на свой и установить файл:

```bash
sudo cp /srv/cwb/deploy/Caddyfile /etc/caddy/Caddyfile
sudo systemctl reload caddy
```

Caddy получит сертификат и сам передаст адрес клиента в заголовке `X-Real-IP`. В сети Oracle открыть входящие TCP 80 и 443. В самой Ubuntu стандартные правила Oracle тоже блокируют эти порты: нужно добавить разрешения для 80 и 443 перед запрещающим правилом в `iptables` и сохранить их после перезагрузки.

## 7. Проверка восстановления

Скачать из B2 последнюю копию и индекс журнала, затем выполнить `npm run restore` в пустую базу и отдельный пустой каталог фото. Для проверки на том же сервере создать отдельную базу PostgreSQL и после проверки остановить или удалить её. Публичный сайт на время проверки восстановления использовать нельзя.

При первом запуске без существующих данных можно загрузить тестовые данные:

```bash
cd /srv/cwb
sudo -u cwb npm run prg:fetch
sudo -u cwb npm run prg:import
sudo -u cwb npm run seed:demo
```
