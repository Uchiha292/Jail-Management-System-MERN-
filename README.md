# Jail Management System

A comprehensive web application built using the MERN stack (MongoDB, Express.js, React, Node.js) to manage jail operations efficiently. This system streamlines processes like inmate tracking, visitation requests, incident reporting, and role-based access control.

## Table of Contents

- [Features](#features)
- [Tech Stack](#tech-stack)
- [Installation](#installation)
- [Backend Setup](#backend-setup)
- [Frontend Setup](#frontend-setup)
- [Environment Variables](#environment-variables)
- [Usage](#usage)
- [Project Structure](#project-structure)
- [Contributors](#contributors)
- [Work Division](#work-division)
- [GitHub Repository](#github-repository)
- [Create React App Info](#create-react-app-info)

## Features

- **Role-Based Access Control:**
  - **Visitor:** Register, request visits (finding the prisoner by exact full name or prisoner ID; visitors cannot browse the prisoner list), view visitation history, access guidelines.
  - **Jailer (Admin):** Manage inmates, handle visitation requests, report incidents, manage cells.
  - **Warden (Super Admin):** Manage users (Jailers), oversee transfers, manage policies, generate reports, audit logs.
- **Centralized Database:** Secure storage and management of inmate, visitor, and staff information.
- **Visitation Management:** Streamlined process for visitors to request visits and for staff to approve/deny them.
- **Incident Reporting:** Tools for Jailers to document and track incidents.
- **Cell Management:** Assign and reassign inmates to cells.
- **Transfer Management:** Jailers and wardens request transfers; wardens approve or reject them and look up any prisoner's transfer history.
- **Reporting:** Generate various reports for analytics and planning (Warden).

## Tech Stack

- **Frontend:** React, React Router, Axios, Vite
- **Backend:** Node.js, Express.js
- **Database:** MongoDB (Atlas)
- **Authentication:** JSON Web Tokens (JWT), optional Google sign-in for existing visitors
- **Styling:** Plain CSS with shared design tokens (`src/index.css`) and components (`src/components/ui.jsx`, `src/styles/ui.css`)
- **Other:** Bcrypt (for password hashing), Dotenv (for environment variables), Cors (for cross-origin requests)

## Installation

1.  **Clone the repository:**
    ```bash
    git clone https://github.com/Uchiha292/Jail-Management-System-Web-Project.git
    cd Jail-Management-System-Web-Project
    ```

2.  Navigate to the project root directory.

## Backend Setup

1.  Navigate to the `backend` directory:
    ```bash
    cd jail-management-system/backend
    ```
2.  Install backend dependencies:
    ```bash
    npm install
    ```
3.  Create a `.env` file in the `backend` directory and add the environment variables as described below.
4.  Start the backend server:
    ```bash
    npm run dev  # restarts on file changes; use 'npm start' to run without watching
    ```
    The backend server should now be running on `http://localhost:5000`.
5.  Optional: fill an empty database with sample data (a warden, jailers, visitors, prisoners in cells, transfers, incidents, visits and guidelines):
    ```bash
    npm run seed
    ```
    It lists the accounts it creates; they all use the password `Password123!`. If the database already has data it changes nothing. `npm run seed -- --reset` deletes all existing data first.
6.  Optional: run the backend tests (CI runs them on every pull request):
    ```bash
    npm test            # both kinds
    npm run test:unit   # single modules (password rules, auth middleware, cell assignment, mailer, models), no database
    npm run test:e2e    # real HTTP requests to the whole API
    ```
    The e2e tests run against a throwaway in-memory MongoDB, never the one in `.env`, and need no `.env`. The first run downloads a MongoDB binary (about 100 MB) and caches it.

## Frontend Setup

1.  Navigate to the `frontend/my-app` directory:
    ```bash
    cd jail-management-system/frontend/my-app
    ```
2.  Install frontend dependencies:
    ```bash
    npm install
    ```
3.  Start the frontend development server:
    ```bash
    npm run dev
    ```
    The frontend should now be running on `http://localhost:5173`.
4.  Optional: run the unit tests for the date, dashboard-figure and CSV helpers in `src/lib` (CI runs them on every pull request):
    ```bash
    npm test
    ```

## Environment Variables

Copy `backend/.env.example` to `backend/.env` and fill in your own values. **Never commit `.env`** — it is git-ignored.

```env
PORT=5000
CORS_ORIGIN=http://localhost:5173   # frontend address(es), comma-separated
MONGO_URI=mongodb+srv://<user>:<password>@<cluster-host>/<db-name>
GOOGLE_CLIENT_ID=<your-google-client-id>   # optional
JWT_SECRET=<random 64-char hex>
FRONTEND_URL=http://localhost:5173   # optional: where password reset links point
SMTP_HOST=   SMTP_PORT=587   SMTP_USER=   SMTP_PASS=   MAIL_FROM=   # optional: email for password resets
TRUST_PROXY=   # set to 1 when deployed behind a proxy (Render, Heroku, nginx)
```

Generate `JWT_SECRET` with `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`. The server refuses to start if `MONGO_URI` or `JWT_SECRET` is missing.

Everyone logs in at `/login` with email and password; the server finds whether the account is a warden, jailer or visitor (an email with several kinds of account is asked which to use). "Forgot password?" emails a link that works once, for 30 minutes. Without `SMTP_HOST`, the backend prints that email, link included, to its console instead of sending it, which is enough for local development.

New passwords (sign-up, adding a jailer or warden, reset) need at least 8 characters, and common passwords or the email address itself are refused; see `backend/services/passwordRules.js`. Older, shorter passwords still log in until they are changed.

Login, password reset and sign-up are rate limited per address: for example 10 wrong passwords for one email in 15 minutes, or 3 reset emails to one address per hour, after which the API answers 429 with how long to wait. The counts live in the server's memory, so a restart clears them. When the API runs behind a proxy, set `TRUST_PROXY=1`, otherwise every visitor shares the proxy's address and one person's typos lock out everyone.

Google sign-in is optional. It lets a visitor who already has an account sign in with a Google account that uses the same email; it cannot create an account, because registration needs a CNIC and contact number. To turn it on, create an OAuth client ID of type "Web application" in Google Cloud Console, add `http://localhost:5173` (and your deployed frontend address) to its authorised JavaScript origins, and set the same ID as `GOOGLE_CLIENT_ID` in `backend/.env` and `VITE_GOOGLE_CLIENT_ID` in `frontend/my-app/.env`. Leave both empty to run without it.

The frontend talks to `http://localhost:5000` by default. To use another backend address, copy `frontend/my-app/.env.example` to `frontend/my-app/.env` and set `VITE_API_URL` (then restart `npm run dev` or rebuild). If the frontend itself is served from a different address, add it to the backend's `CORS_ORIGIN`.

### Upgrading an existing database

Databases created before the schema fixes may hold emails with capital letters (those accounts could no longer sign in) prisoners whose `cellNumber` disagrees with the cell that lists them, and transfers saved with the old `approved` flag instead of a `status` (those do not show as pending until fixed). From `backend`, run `npm run fix:data` to see what would change, then `npm run fix:data -- --apply` to change it. Anything it cannot decide by itself, such as two accounts whose emails differ only by case, is listed for you to fix by hand.
