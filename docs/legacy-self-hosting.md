# Legacy self-hosted Galo Routine

The Express/SQLite service, installable web app and server-paired Android RC are deprecated. This guide is for households that already operate them. New Android development uses Firebase. [Official Android app](../README.md) · [Paired Android RC](https://github.com/andrepaim/galo-routine/releases/tag/android-1.0.0-rc.1)

## Install and pair the legacy clients

Use the same release tag for the server, PWA and paired APK. The PWA signs a parent in with Google. The family area issues a one-use pairing code and designates the Android device for child or parent access. Parent devices use the family PIN for approvals and edits. Install RC updates over the existing paired app to retain the device's pending work. [Family, pairing and upgrade guide](android/family-alpha.md)

To try the paired edition locally with a fictional household, use Node.js 22 and run these commands from the repository root in a checkout of the RC tag.

```sh
npm --prefix backend ci
npm --prefix frontend ci
npm --prefix frontend run build
node backend/src/alpha-fixture.js
```

The fixture creates a temporary database, serves the built PWA at `http://127.0.0.1:3203/__fixture/login` and prints pairing details. The family guide includes the USB port forwarding command and a two-device test.

## Existing server configuration

| Setting | Purpose |
| --- | --- |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | OAuth credentials for the parent sign-in on the legacy website |
| `PUBLIC_URL` | Public origin of that site. Register its `/api/auth/google/callback` with Google. |
| `SESSION_SECRET` | Persistent secret for signing the server's sessions |
| `ALLOWED_EMAILS` | Comma-separated list of permitted parent Google accounts |
| `DB_PATH` | Path to this installation's SQLite database. The direct Node service defaults to `backend/galo-routine.db`. |
| `NODE_ENV` | Set to `production` on the deployed service. |

For a development server with your own OAuth configuration, install the locked dependencies as above and adapt the [environment template](../.env.example). Set an absolute, writable `DB_PATH` outside the production data directory. Supply the variables to the service through its environment, or load the root environment file explicitly. The following commands run in separate terminals from the repository root.

```sh
node --env-file=.env backend/src/index.js
```

```sh
npm --prefix frontend run dev
```

The API binds to `127.0.0.1:3200`. Vite prints the local website URL and forwards `/api` requests to the backend. The React frontend uses Zustand and server-sent events to refresh family screens after writes. The server owns approvals, redemptions, star accounting and the SQLite database in WAL mode.

## Existing deployments

**systemd and Apache.** The service typically runs with `WorkingDirectory=/path/to/galo-routine/backend`, `ExecStart=/usr/bin/node src/index.js`, `Restart=always` and an `EnvironmentFile` containing the configuration above. Inspect the running service with `systemctl status galo-routine.service`. After testing a compatible upgrade and verifying a backup, operators restart it with `systemctl restart galo-routine.service`.

Apache serves the built frontend and proxies API requests to the loopback backend.

```apache
ProxyPreserveHost On
ProxyPass /api/ http://127.0.0.1:3200/api/
ProxyPassReverse /api/ http://127.0.0.1:3200/api/
```

The existing `bash deploy.sh` command builds the PWA and copies it to `/var/www/rotinadoatleticano/`. Check the deployment target and install the frontend dependencies before using it. [Deployment script](../deploy.sh)

**Docker Compose.** The repository also contains the original two-stage Docker build and Compose definition. Compose loads the root `.env`, sets `DB_PATH=/app/data/galo-routine.db` and mounts the `galo-data` volume there. Preserve the existing volume during upgrades. [Compose service](../docker-compose.yml) · [Dockerfile](../Dockerfile)

**Backups and migration.** Take a consistent copy with the SQLite backup API or `sqlite3`'s `.backup`. Check the restored copy with `PRAGMA integrity_check` and rehearse the upgrade there. The example backup script uses installation-specific paths and a 30-day retention window. Compare pending completions, approvals, rewards, balances and proof attachments before a cutover. The Firebase APK installs separately and leaves pending actions in the paired installation. Keep that app and its data while awaiting a rehearsed household migration. [Backup script](../scripts/backup-db.sh) · [Paired-app upgrade steps](android/family-alpha.md) · [Firebase migration and rollback plan](firebase-migration-plan.md)

## Screens and operations

| Screen | What the legacy family can do |
| --- | --- |
| `/login`, `/register` | Sign in with an authorized Google account and set up a family |
| `/child` | Check today's routine, complete a task, celebrate with a headline and redeem rewards |
| `/parent-pin`, `/parent` | Unlock the parent area and review completions, proofs and redemption requests |
| `/parent/manage` | Edit tasks, periods and prizes, including suggested match-day rewards |

The legacy feed reads ESPN fixtures and club news. The server refreshes its shared cache, retaining previous headlines when a feed is unavailable. The existing daily job can publish suggestions for the next home match or a late weekday TV game and optionally send a Telegram home-match alert. The admin import script belongs to the self-hosted installation. [Feed job](../scripts/galo-matches.mjs) · [Task import](../scripts/import-tasks-admin.mjs)

For the paired Android layout, see the [seven-second goal recording](https://github.com/andrepaim/galo-routine/releases/download/android-1.0.0-rc.1/galo-routine-1.0-goal.mp4), [standalone design guide](https://github.com/andrepaim/galo-routine/releases/download/android-1.0.0-rc.1/design-system.html), [Android screenshots](../screenshots/android/), [design reference](../pronto/DESIGN.md) and [Pronto model](../pronto/README.md). The [web screenshots](../screenshots/) and [original self-hosting README](https://github.com/andrepaim/galo-routine/blob/android-1.0.0-rc.1/README.md) preserve the web app's layout, project history and original MIT license statement.
