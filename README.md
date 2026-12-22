# Jail Management System

A web application built on the MERN stack (MongoDB, Express.js, React, Node.js) for running a jail's day-to-day work: tracking inmates and cells, booking and reviewing visits, reporting incidents, handling transfers, and giving each role its own dashboard.

## Table of Contents

- [Features](#features)
- [Tech Stack](#tech-stack)
- [Project Structure](#project-structure)
- [Getting Started](#getting-started)
- [Backend Setup](#backend-setup)
- [Frontend Setup](#frontend-setup)
- [Environment Variables](#environment-variables)
- [Accounts and Sign-in](#accounts-and-sign-in)
- [Rules the App Enforces](#rules-the-app-enforces)
- [Upgrading an Existing Database](#upgrading-an-existing-database)
- [Not Built Yet](#not-built-yet)
- [Continuous Integration](#continuous-integration)

## Features

- **Three roles, each with a live dashboard:**
  - **Visitor:** Register, request visits (finding the prisoner by exact full name or prisoner ID; visitors cannot browse the prisoner list), view visitation history, read the guidelines.
  - **Jailer:** Add and edit prisoners, assign and reassign cells, approve or deny visit requests, report incidents, request transfers.
  - **Warden:** Add and deactivate jailers, add other wardens, approve or reject transfers and look up any prisoner's transfer history, manage the visitation guidelines, view incident-frequency and prisoner-demographics reports. Only a warden can delete a prisoner's record or a visit request.
- **Visitation management:** Visitors request visits; jailers work through a queue of pending requests. Only a pending request can be approved or denied.
- **Incident reporting:** Jailers and wardens record incidents; only the person who reported one can edit or delete it.
- **Cell management:** Assign prisoners to cells and move them between cells, and change a cell's number of places, with capacity kept consistent.
- **Transfers:** Jailers and wardens request transfers; wardens approve or reject them.
- **CSV export:** Prisoner, incident and visit lists can be downloaded as CSV.
- **Account security:** One login for every role, password reset by email, password rules, rate limits on login and reset, and every session ends when a password changes.

## Tech Stack

- **Frontend:** React 18, React Router 7, Axios, Vite, Vitest
- **Backend:** Node.js, Express, Mongoose, Jest, Supertest
- **Database:** MongoDB (Atlas or local)
- **Authentication:** JSON Web Tokens (JWT), bcrypt password hashing, optional Google sign-in for existing visitors
- **Email:** Nodemailer (password reset emails)
- **Styling:** Plain CSS with shared design tokens (`src/index.css`) and components (`src/components/ui.jsx`, `src/styles/ui.css`)

## Project Structure

```
.
├── .github/workflows/ci.yml   # CI: backend tests, frontend lint/tests/build
└── jail-management-system/
    ├── backend/
    │   ├── app.js             # Express app (middleware + routes), used by the server and the tests
    │   ├── index.js           # Connects to MongoDB and starts the server
    │   ├── config/            # Database connection
    │   ├── controllers/       # Request handlers, one per area
    │   ├── middleware/        # Auth (JWT, roles) and rate limits
    │   ├── models/            # Mongoose schemas
    │   ├── routes/            # Express routers, mounted under /api/...
    │   ├── services/          # Cell assignment, mailer, password rules
    │   ├── scripts/           # seed, fix-data, check-routes
    │   └── tests/             # unit/ and e2e/ (Jest)
    └── frontend/
        └── src/
            ├── api/           # One file per backend area; every API call lives here
            ├── components/    # Layouts, dashboards, shared UI
            ├── lib/           # Auth, API config, date/CSV/dashboard helpers (+ tests)
            ├── pages/         # auth/, public/, visitor/, jailer/, warden/, staff/
            └── styles/
```

## Getting Started

You need Node.js (22 is what CI uses) and a MongoDB database, such as a free MongoDB Atlas cluster.

The backend uses transactions (moving a prisoner between cells, deleting a prisoner), which MongoDB only allows on a replica set. Atlas clusters always are one. A local `mongod` must be started as a one-member replica set: run it with `--replSet rs0`, then run `mongosh --eval "rs.initiate()"` once. Without that, those requests fail with a server error.

```bash
git clone https://github.com/Uchiha292/Jail-Management-System-MERN-.git
cd Jail-Management-System-MERN-/jail-management-system
```

Then set up the backend and the frontend, each in its own terminal.

## Backend Setup

1.  Go to the backend and install its dependencies:
    ```bash
    cd backend
    npm install
    ```
2.  Copy `.env.example` to `.env` and fill it in (see [Environment Variables](#environment-variables)).
3.  Start the server:
    ```bash
    npm run dev   # restarts on file changes; 'npm start' runs without watching
    ```
    The API runs on `http://localhost:5000`.
4.  Optional: fill an empty database with sample data (a warden, jailers, visitors, prisoners in cells, transfers, incidents, visits and guidelines):
    ```bash
    npm run seed
    ```
    It lists the accounts it creates; they all use the password `Password123!`. If the database already has data it changes nothing. `npm run seed -- --reset --yes-wipe <dbname>` deletes all existing data in `<dbname>` first. Because of that published password, the seed never runs with `NODE_ENV=production`, and it only fills a database on your own machine (`localhost`) unless you name it in `SEED_ALLOW_DB` in `backend/.env` (for a development database on Atlas, say). Never list the production database there.
5.  Optional: run the tests:
    ```bash
    npm test            # unit and e2e
    npm run test:unit   # single modules (password rules, auth middleware, cell assignment, mailer, models), no database
    npm run test:e2e    # real HTTP requests to the whole API
    npm run check:routes  # checks every route file loads
    ```
    The e2e tests run against a throwaway in-memory MongoDB (a one-member replica set, for transactions), never the one in `.env`, and need no `.env`. The first run downloads a MongoDB binary (about 100 MB) and caches it.

## Frontend Setup

1.  Go to the frontend and install its dependencies:
    ```bash
    cd frontend
    npm install
    ```
2.  Start the development server:
    ```bash
    npm run dev
    ```
    The app runs on `http://localhost:5173`.
3.  Other scripts:
    ```bash
    npm test          # unit tests for the date, dashboard-figure and CSV helpers in src/lib
    npm run lint      # ESLint, no warnings allowed
    npm run build     # production build into dist/
    npm run preview   # serve the production build locally
    ```

## Environment Variables

### Backend (`backend/.env`)

Copy `backend/.env.example` to `backend/.env` and fill in your own values. **Never commit `.env`**: it is git-ignored.

```env
PORT=5000
CORS_ORIGIN=http://localhost:5173   # frontend address(es), comma-separated
MONGO_URI=mongodb+srv://<user>:<password>@<cluster-host>/<db-name>
JWT_SECRET=<random 64-char hex>
GOOGLE_CLIENT_ID=                   # optional: Google sign-in
FRONTEND_URL=http://localhost:5173  # optional: where password reset links point
SMTP_HOST=   SMTP_PORT=587   SMTP_USER=   SMTP_PASS=   MAIL_FROM=   # optional: email for password resets
TRUST_PROXY=                        # set to 1 when deployed behind a proxy (Render, Heroku, nginx)
SETUP_TOKEN=                        # needed once, to create the first warden (16+ characters)
SEED_ALLOW_DB=                      # optional: a remote dev database npm run seed may fill
```

Generate `JWT_SECRET` and `SETUP_TOKEN` with `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`. The server refuses to start if `MONGO_URI` or `JWT_SECRET` is missing.

### Frontend (`frontend/.env`, optional)

The frontend talks to `http://localhost:5000` by default. To use another backend address, copy `frontend/.env.example` to `frontend/.env` and set `VITE_API_URL` (then restart `npm run dev` or rebuild). If the frontend itself is served from a different address, add it to the backend's `CORS_ORIGIN`. Vite bakes these values into the build, so never put secrets in this file.

### Google sign-in (optional)

Google sign-in lets a visitor who already has an account sign in with a Google account that uses the same email. It cannot create an account, because registration needs a CNIC and contact number. To turn it on, create an OAuth client ID of type "Web application" in Google Cloud Console, add `http://localhost:5173` (and your deployed frontend address) to its authorised JavaScript origins, and set the same ID as `GOOGLE_CLIENT_ID` in `backend/.env` and `VITE_GOOGLE_CLIENT_ID` in `frontend/.env`. Leave both empty to run without it.

## Accounts and Sign-in

- **First warden:** On a new, empty database, set `SETUP_TOKEN` in `backend/.env`, restart the server, and open `/register/warden` to create the first warden account with that token. Without the token nobody can, so whoever finds a fresh deployment first cannot make themselves its warden. Once one warden exists, only a logged-in warden can add more, and you can remove `SETUP_TOKEN`. (Or run `npm run seed` to get sample accounts.)
- **Jailers** are added by a warden from *Manage Jailers*. **Visitors** register themselves at `/register`.
- **Confirming a visitor's email:** A new visitor account cannot log in until its email is confirmed: sign-up emails a link that works once, for 24 hours, and opening it logs the visitor in. The login page offers to send the link again. Someone who came from *Continue with Google* is confirmed at once, since Google has checked the email. Google sign-in never logs into an unconfirmed account, so nobody can sign up with another person's email and wait for them to use Google. An account still unconfirmed when its link expires is replaced if someone signs up again with its email, CNIC or contact number. Visitor accounts made before this existed, and the seed data's, count as confirmed. Without `SMTP_HOST`, the link is printed to the backend console, like reset links.
- **One email, several roles:** The same email may have a warden, a jailer and a visitor account. Only the same role refuses a repeated email. Two wardens may share a name.
- **Login:** Everyone logs in at `/login` with email and password; the server works out whether the account is a warden, jailer or visitor (an email with several kinds of account is asked which to use). A login lasts one hour; when it runs out, the app asks for the password again over the page you are on, so nothing typed is lost.
- **Password reset:** "Forgot password?" emails a link that works once, for 30 minutes. Asking again sends a new link without cancelling the earlier ones, so nobody can cancel someone's reset by asking in their name; using any link cancels them all. The new password may not be the account's email. An email with several kinds of account gets one link for each, and each link changes that one account's password. A deactivated jailer gets no link. Without `SMTP_HOST`, the backend prints that email, link included, to its console instead of sending it, which is enough for local development. Changing a password ends every existing session for that account.
- **Deleting and restoring:** Deleting a prisoner, visit request, cell, incident or guideline hides it rather than removing it: it stays in the database with a `deletedAt` date and is left out of every list, lookup and report. A warden can bring it back with *Restore* in the audit log. A restored prisoner comes back without a cell, and the visits denied and transfers rejected when they were deleted stay that way. A deleted cell's number, or a deleted visit request's day, can be used again; the old record then cannot be restored.
- **Audit log:** Deletions, restores, deactivating or reactivating a jailer, and approving or rejecting a transfer are each logged with who did it, when, and a copy of the record as it then was (never a password). Wardens read it under *Administration > Audit log*. Nothing in the app changes or removes log entries.
- **Deactivating a jailer** ends their sessions at once. If they are reactivated, they log in again.
- **Visitor details:** The CNIC must be 13 digits (stored as `35202-1234567-1`) and the contact a Pakistani mobile number (stored as `03001234567`); see `backend/services/validation.js`. Staff can see visitors' details.
- **Password rules:** New passwords (sign-up, adding a jailer or warden, reset) need at least 8 characters, and common passwords or the email address itself are refused; see `backend/services/passwordRules.js`. Older, shorter passwords still log in until they are changed.
- **Rate limits:** Login, password reset, sign-up and first-warden setup are rate limited per address, and visit requests per visitor account (20 an hour): for example 10 wrong passwords for one email in 15 minutes, or 3 reset emails to one address per hour, after which the API answers 429 with how long to wait. One account also takes at most 30 wrong passwords an hour from all addresses together, so many machines cannot guess a password between them; resetting the password by email lifts that limit at once. The counts are kept in MongoDB, so several servers share them and a restart does not clear them. When the API runs behind a proxy, set `TRUST_PROXY=1`, otherwise every visitor shares the proxy's address and one person's typos lock out everyone.

- **Errors:** When something fails on the server, the API answers with a short message only; the details (database errors and the like) go to the server log. A body that is not JSON answers 400, one over 20 KB answers 413, and an unknown `/api` address answers 404, all as JSON.
- **Security headers:** The API sends the usual security headers (through `helmet`). The built frontend carries a Content-Security-Policy that lets the page run only its own scripts and Google's sign-in button, and talk only to the API (`VITE_API_URL`) and Google; see `frontend/csp.js`. The login token is still kept in the browser's `localStorage`: the policy is what stops an injected script from reading it.

## Rules the App Enforces

- **Whole numbers:** Prisoner ages and cell capacities are whole numbers. Ages have no upper limit.
- **Dates** (visit, transfer and admission days) are sent as `YYYY-MM-DD`, optionally with a UTC time (`2027-01-05T10:00:00Z`), and kept as midnight UTC of that day. Other formats are refused, so the day saved never depends on the server's time zone.
- **Text** fields must be text, and are trimmed and limited in length: names 100 characters, crimes and guideline titles 200, facility names 120, cell numbers 20, descriptions 5000.
- **Cell numbers** are stored trimmed and in capital letters, so `a-1`, ` A-1` and `A-1` are one cell. A cell's capacity can be changed, but not below the number of prisoners in it.
- **Sentences** are kept as years and months, or as a life sentence, with the day the prisoner was admitted. The release date is worked out from them; a life sentence has none.
- **The prisoner list** can be searched (name, crime, cell), filtered by cell, "no cell" and age group, and sorted by name, age, cell, release date or newest. It shows 25 prisoners a page, and the filters are kept in the page address. Its CSV has every prisoner matching the filters. The API (`GET /api/prisoners`) takes the same filters as query parameters; see `backend/controllers/prisonerController.js`.
- **Lists come a page at a time.** Every list in the API (prisoners, cells, visits, visit history, transfers, incidents, guidelines, jailers, visitors, the audit log and the incident frequency report) takes `?page=1&limit=10` (`limit` up to 100, 10 by default) and answers `{ data, pagination }`, where `pagination` is `{ page, limit, total, totalPages, hasNextPage, hasPrevPage }`. A `page` or `limit` that is not a whole number in range is refused with 400. Some lists also take filters (`status` on visits and transfers, `severity` on incidents, `when=upcoming|past` on visit history) and answer `counts` for the page's tabs. The staff home pages get their figures from `GET /api/dashboard`, counted by the database, and CSV downloads collect every page.
- **Prisoner updates are all or nothing:** If any detail is invalid or the new cell is full, nothing changes.
- **Deleting a prisoner** keeps their visits, transfers and incidents as history. Their pending visit requests are denied and their pending transfer is rejected.
- **Visits** are booked by the day, and days follow UTC. A visitor may not request the same prisoner on the same day twice, unless the earlier request was denied.
- **Transfers** may be dated in the past, to record one that already happened. Once a transfer is approved, no visit to that prisoner can be booked or approved from the transfer day on, and pending visits from that day are denied.
- **Requests time out** after 20 seconds. Nothing is resent automatically.

## Upgrading an Existing Database

Databases created before the schema fixes may hold emails with capital letters (those accounts could no longer sign in), prisoners whose `cellNumber` disagrees with the cell that lists them, and transfers saved with the old `approved` flag instead of a `status` (those do not show as pending until fixed). Prisoners saved before sentences were kept in months get their months and release date from their sentence text, with the day their record was created as the admission day; a sentence it cannot read (such as "ten years") is listed for you to re-enter. Older databases also keep a unique index on warden names, which blocks two wardens sharing a name, and may have cell numbers in lower case. They may also hold decimal ages or capacities, or duplicate pending visits; these are reported for you to fix by hand. Incidents reported before reporters were recorded can be edited by a warden only. Databases from before soft delete keep unique indexes on cell numbers and on a visitor's pending request per prisoner and day; the script drops them, and the server builds replacements that ignore deleted records the next time it starts. From `backend`, run `npm run fix:data` to see what would change, then `npm run fix:data -- --apply` to change it. Anything it cannot decide by itself, such as two accounts whose emails differ only by case, is listed for you to fix by hand.

## Not Built Yet

These are in the project's scope document but not built. They are listed here so testers do not expect them:

- **Messaging** between visitors and prisoners (scope 1.4, optional).
- **Visit times and rescheduling:** Visits have a day but no time, and staff cannot move an approved visit (scope 1.2.1, 2.2.2).
- **Notifications** to visitors when a request is decided (scope 2.6). Visitors see the status on their history page.
- **Incident status** such as resolved or under investigation (scope 2.3.2).
- **Monthly or quarterly reports**, and visitation statistics (scope 2.5, 3.5).
- **Role and permission settings** beyond the three fixed roles (scope 3.1.2).
- **Document uploads** for inmates, policies or legal matters (scope 3.3.2).
- **Audit logs and security alerts** (scope 3.4).
- **System settings** such as visitation policies and notification preferences (scope 3.6).

## Continuous Integration

GitHub Actions ([.github/workflows/ci.yml](.github/workflows/ci.yml)) runs on every pull request and every push to `main`:

- **Backend:** route files load, unit tests, e2e tests (in-memory MongoDB).
- **Frontend:** lint, unit tests (in two far-apart time zones, to catch date bugs), production build.
