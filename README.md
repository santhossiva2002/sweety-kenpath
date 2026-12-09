# Sweety

Sweety is a small web app for recording blood glucose readings and reviewing daily and monthly summaries. It uses **React**, **Node.js/Express**, and **PostgreSQL**. This is a take-home demo, not a medical device. Use fictional data only, especially in recordings or screenshots.

## Quick start (Docker Desktop)

Start Docker Desktop and open a terminal in this folder. Then run:

```sh
docker compose up --build --wait
docker compose exec app npm run seed
```

Open [http://localhost:4173](http://localhost:4173). Try the seeded account `demo@example.com` / `SweetyDemo123!`, or create a separate test account. The seed uses fictional readings and can be run again. To stop, run `docker compose down`; the database volume is preserved.

Compose starts PostgreSQL, waits for it to accept connections, builds the frontend and runs the database migration before starting the app. Defaults are for the local demo; copy the root `.env.example` to `.env` to change the web port or database defaults before first startup. Use URL-safe database credentials here, or provide a correctly encoded connection URL for a separate database.

## Run the API and React separately

Install Node.js 22.12+ and PostgreSQL 17 (or another compatible local PostgreSQL version). Create an empty PostgreSQL database such as `sweety` and a user that can connect and create tables there. In PowerShell on the LOQ:

```powershell
cd server
Copy-Item .env.example .env
# Open server/.env and set DATABASE_URL to your local database.
npm ci
npm run migrate
npm run seed
npm run dev
```

In a second terminal, from the project root:

```sh
cd client
npm ci
npm run dev
```

Open the localhost URL printed by Vite. The Vite dev server proxies `/api` to Express on port 3001. Use the same site address throughout (for example, do not switch from `localhost` to `127.0.0.1` mid-session). For a normal app build, run `npm run build` in `client`, then set `FRONTEND_DIST` to the absolute path of `client/dist` and run `npm start` in `server`.

## Tests

From `server`:

```sh
npm ci
npm test
```

Set `TEST_DATABASE_URL` to a **dedicated local test database** whose user may create schemas to include the PostgreSQL integration tests. For example, in PowerShell:

```powershell
$env:TEST_DATABASE_URL = "postgresql://sweety:YOUR_LOCAL_PASSWORD@localhost:5432/sweety_test"
npm run test:integration
```

The integration suite creates an isolated schema and leaves existing app readings alone. Running the default test command without `TEST_DATABASE_URL` does not establish that database integration passed. From `client`, run `npm ci`, `npm test` for the validation helper tests, and `npm run build` to check the production build.

## What the app does

- Register, log in, and sign out. Passwords are hashed with bcrypt; a browser session has access only to its owner’s records.
- Add, view, edit, and delete readings. Each accepts a valid date no later than today, a whole number from 40–600 mg/dL, and one of four meal slots. A database uniqueness constraint prevents two entries for the same user, day, and slot, even if two requests arrive together. Four slots mean at most four readings a day.
- Pick a date to view the day, the first of its month through the selected date, and the **full calendar month before that selected date**. Each report shows min, max, average to one decimal, and count. The daily report also lists readings. For an empty range, no stats are fabricated.

## Notes

- Calendar dates use Asia/Kolkata so the rule for “today” is consistent. Readings are stored as dates, not instants; meal slots are named categories, not clock times.
- The Docker setup is for local demo use. A real deployment would need HTTPS, secure-cookie configuration, login rate limiting, monitoring, backups and a proper privacy and security review. There are no clinical alerts or medical recommendations.
- With more time, useful additions would be paginated history and automated accessibility coverage. Neither is necessary for the core demo.

See [the demo walkthrough](docs/DEMO.md) for a short recording plan and code pointers.

### Verification performed

The server suite reported 11 passes with PostgreSQL 17.5 (including the integration suite's parent test); the client reported 4 passes and a clean production build. A Chromium smoke test passed against both the production build served by Express and the Vite development proxy: register, sign in, submit and validate a reading, edit it, refresh, delete it, sign out, and verify reports with a separate synthetic account. A 390 px viewport check confirmed no page-level horizontal overflow.

Docker Compose configuration was syntax-checked; Docker Desktop itself was not available on the test machine.
