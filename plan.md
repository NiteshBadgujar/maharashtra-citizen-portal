# Maharashtra Relief Portal — Project Plan

## Project Overview

A web portal for managing disaster-affected citizen registrations across all 36 districts
and ~358 talukas of Maharashtra, with OTP-based verification and profile management.

**Stack:** FastAPI + PostgreSQL + React (or Next.js)
**Auth:** OTP-only (no passwords) + JWT session tokens

---

## Phase 1 — Project Setup & Database Foundation

### 1.1 Environment Setup
- [ ] Create project folder structure (`app/models`, `app/schemas`, `app/routers`, `app/services`, `app/dependencies`, `app/utils`)
- [ ] Set up Python virtual environment
- [ ] Install core dependencies: `fastapi`, `uvicorn`, `sqlalchemy`, `alembic`, `psycopg2-binary`, `python-jose`, `passlib`, `python-dotenv`, `slowapi`
- [ ] Set up `.env` file with DB URL, JWT secret, OTP config, SMTP/Twilio credentials
- [ ] Configure `docker-compose.yml` for local PostgreSQL instance
- [ ] Set up Alembic for database migrations

### 1.2 Database Models
- [ ] `districts` table — id, name
- [ ] `talukas` table — id, name, district_id (FK), is_disaster_affected (bool)
- [ ] `users` table — UUID primary key, all registration fields, mobile_verified, email_verified, timestamps
- [ ] `otp_logs` table — target (mobile/email), purpose (enum), otp_hash, attempts, resend_count, is_used, expires_at
- [ ] Run initial Alembic migration
- [ ] Verify all tables and foreign keys in DB


### 1.3 Seed Data
- [ ] Prepare `seed_data/maharashtra.json` with all 36 districts
- [ ] Add all talukas under each district (~358 total)
- [ ] Classify each taluka as `is_disaster_affected: true/false`
- [ ] Write a seeder script (`seed.py`) to load JSON into DB
- [ ] Run seeder and verify counts in DB

**Checkpoint:** All tables created, seeded, and verified before moving forward.

---

## Phase 2 — Core API Development (FastAPI)

### 2.1 App Bootstrap
- [ ] Set up `main.py` with FastAPI app instance
- [ ] Configure CORS middleware (allow frontend origin only)
- [ ] Register all routers with `/api` prefix
- [ ] Add global exception handlers
- [ ] Confirm Swagger UI loads at `/docs`

### 2.2 District & Taluka Endpoints

| Method | Endpoint | Description |
|--------|----------|-------------|
| GET | `/api/districts` | List all 36 districts |
| GET | `/api/districts/{id}/talukas` | Talukas filtered by district |
| GET | `/api/talukas/{id}` | Single taluka with disaster classification |

- [ ] Write Pydantic schemas for district and taluka responses
- [ ] Implement router with DB queries
- [ ] Test in Swagger UI — verify taluka filtering works correctly

### 2.3 OTP Service (Core Logic)

**Rules:**
- OTP: 6-digit, cryptographically random (`secrets` module)
- Hashed with SHA-256 before storing — raw OTP never stored
- Expiry: 5 minutes
- Max wrong attempts: 5 (OTP invalidated after)
- Max resends: 3 per session (cooldown after)

- [ ] `generate_otp()` — returns raw 6-digit string
- [ ] `hash_otp(otp)` — returns SHA-256 hex digest
- [ ] `create_otp_record(db, target, purpose)` — invalidates old OTPs, creates new OTPLog
- [ ] `verify_otp(db, target, purpose, raw_otp)` — checks hash, increments attempts, marks used
- [ ] `check_resend_limit(db, target, purpose)` — returns bool

### 2.4 OTP Delivery Services (Dev Mode First)
- [ ] `sms_service.py` — send OTP via Twilio/MSG91; in DEV_MODE, print to console
- [ ] `email_service.py` — send OTP via SMTP/SendGrid; in DEV_MODE, print to console
- [ ] Toggle delivery with `DEV_MODE=true` in `.env`

### 2.5 Auth Endpoints

| Method | Endpoint | Body | Description |
|--------|----------|------|-------------|
| POST | `/api/auth/send-otp` | `{ target, purpose }` | Send OTP to mobile or email |
| POST | `/api/auth/verify-otp` | `{ target, purpose, otp }` | Verify OTP, return short-lived token |
| POST | `/api/auth/login` | `{ identifier }` | Check if registered, trigger login OTP |
| POST | `/api/auth/login/verify` | `{ identifier, otp }` | Verify login OTP, return session JWT |

- [ ] `send-otp`: check resend limits, generate OTP, store hash, deliver via service
- [ ] `verify-otp`: verify hash, mark used, return temporary verification JWT (10 min)
- [ ] `login`: check user exists, trigger OTP
- [ ] `login/verify`: verify OTP, issue full session JWT (24 hours)

### 2.6 Registration Endpoints

| Method | Endpoint | Description |
|--------|----------|-------------|
| POST | `/api/users/check-duplicate` | Check if mobile/email already registered |
| POST | `/api/users/register` | Full registration with verification tokens |

- [ ] `check-duplicate`: query users table, return `{ mobile_taken, email_taken }`
- [ ] `register`: validate both verification JWTs, validate all fields, create user
- [ ] Confirm taluka belongs to selected district (server-side check)
- [ ] Auto-suggest `is_disaster_affected` from taluka but allow user override

### 2.7 User Profile Endpoints

| Method | Endpoint | Auth | Description |
|--------|----------|------|-------------|
| GET | `/api/users/me` | ✅ | View own profile |
| PATCH | `/api/users/me` | ✅ | Edit personal info |
| POST | `/api/users/me/change-mobile` | ✅ | Trigger new OTP for mobile change |
| POST | `/api/users/me/change-email` | ✅ | Trigger new OTP for email change |

- [ ] `get_current_user` dependency using JWT
- [ ] PATCH validates all updated fields before saving
- [ ] Mobile/email change requires fresh OTP re-verification before update

**Checkpoint:** All endpoints working in Swagger UI with DEV_MODE OTPs.

---

## Phase 3 — Security & Reliability Layer

- [ ] Add rate limiting with `slowapi`:
  - `/api/auth/send-otp` → max 3 requests/15 min per IP
  - `/api/auth/verify-otp` → max 10 requests/15 min per IP
  - `/api/users/register` → max 5 requests/hour per IP
- [ ] Add input sanitization middleware
- [ ] Validate Indian mobile format server-side: `^[6-9]\d{9}$`
- [ ] Validate email with regex + lowercase before storing
- [ ] Age bounds check: 5–120
- [ ] Confirm taluka–district consistency in registration payload
- [ ] Add `updated_at` timestamps on every profile edit
- [ ] Store `last_login` on successful login

---

## Phase 4 — Integration Testing

- [ ] Create Postman or Bruno collection for all endpoints
- [ ] Test full registration flow end-to-end:
  - `check-duplicate` → `send-otp (mobile)` → `verify-otp (mobile)` → `send-otp (email)` → `verify-otp (email)` → `register`
- [ ] Test full login flow:
  - `login` → `login/verify` → `GET /users/me`
- [ ] Test edge cases:
  - Duplicate mobile registration
  - Duplicate email registration
  - Expired OTP
  - Exceeded OTP attempts
  - Wrong taluka for selected district
  - Missing required fields
  - Taluka filter after district change
- [ ] Test rate limiting triggers correctly
- [ ] Test profile edit with changed mobile/email (OTP re-verify)

---

## Phase 5 — Real OTP Delivery

- [ ] Set up Twilio account / MSG91 account for SMS
- [ ] Set up SendGrid / SMTP for email
- [ ] Add credentials to `.env`
- [ ] Switch `DEV_MODE=false`
- [ ] Test real OTP delivery end-to-end
- [ ] Monitor delivery logs and failure rates

---

## Phase 6 — Frontend Development

### 6.1 Setup
- [ ] Initialize React / Next.js project
- [ ] Install Axios or TanStack Query for API calls
- [ ] Set up environment variable for API base URL
- [ ] Set up routing

### 6.2 Pages & Components

| Page | Key Components |
|------|---------------|
| `/register` | Full registration form |
| `/login` | Identifier input + OTP input |
| `/profile` | View profile |
| `/profile/edit` | Edit personal info |
| `/verify-mobile` | OTP input step (mobile) |
| `/verify-email` | OTP input step (email) |

### 6.3 Registration Form Logic
- [ ] District dropdown → triggers taluka dropdown refetch
- [ ] Taluka selection auto-fills `is_disaster_affected` suggestion
- [ ] Run `check-duplicate` on mobile/email blur (before OTP step)
- [ ] Send OTP for mobile → verify → store temp token in memory/state
- [ ] Send OTP for email → verify → store temp token in memory/state
- [ ] Final form submit sends both tokens + all fields
- [ ] Clear taluka selection when district changes
- [ ] Real-time field validation (mobile format, age bounds, required fields)

### 6.4 Login Flow
- [ ] Input for mobile or email
- [ ] OTP input component with resend timer
- [ ] Store JWT in `httpOnly` cookie or secure memory (not localStorage)
- [ ] Redirect to profile on success

### 6.5 Profile Management
- [ ] Display all fields from `GET /users/me`
- [ ] Edit form with same validations as registration
- [ ] Mobile/email change triggers new OTP verification step

---

## Phase 7 — Deployment

- [ ] Set up production PostgreSQL (Railway, Supabase, or self-hosted)
- [ ] Deploy FastAPI backend (Render, Railway, or VPS)
- [ ] Deploy frontend (Vercel, Netlify, or VPS)
- [ ] Configure CORS for production domains only
- [ ] Enable HTTPS (required — OTP traffic must be encrypted)
- [ ] Set up environment variables in production hosting
- [ ] Run Alembic migrations on production DB
- [ ] Run seeder on production DB
- [ ] Smoke test all flows on production

---

## Database Schema Reference

```
districts
  id          INTEGER PK
  name        VARCHAR(100) UNIQUE

talukas
  id                   INTEGER PK
  name                 VARCHAR(100)
  district_id          INTEGER FK → districts.id
  is_disaster_affected BOOLEAN

users
  id               UUID PK
  full_name        VARCHAR(150)
  age              INTEGER
  gender           ENUM(Male, Female, Other)
  marital_status   ENUM(Married, Unmarried)
  mobile           VARCHAR(10) UNIQUE
  email            VARCHAR(255) UNIQUE
  profession       ENUM(Student, Employee, Farmer, Other)
  address          TEXT
  district_id      INTEGER FK → districts.id
  taluka_id        INTEGER FK → talukas.id
  is_disaster_affected  BOOLEAN
  mobile_verified  BOOLEAN DEFAULT false
  email_verified   BOOLEAN DEFAULT false
  last_login       TIMESTAMP
  created_at       TIMESTAMP
  updated_at       TIMESTAMP

otp_logs
  id           INTEGER PK
  target       VARCHAR(255)         -- mobile number or email
  purpose      ENUM(mobile_verify, email_verify, login)
  otp_hash     VARCHAR(255)         -- SHA-256, never raw
  attempts     INTEGER DEFAULT 0
  resend_count INTEGER DEFAULT 0
  is_used      BOOLEAN DEFAULT false
  expires_at   TIMESTAMP
  created_at   TIMESTAMP
```

---

## API Endpoint Summary

```
GET  /api/districts
GET  /api/districts/{id}/talukas
GET  /api/talukas/{id}

POST /api/auth/send-otp
POST /api/auth/verify-otp
POST /api/auth/login
POST /api/auth/login/verify

POST /api/users/check-duplicate
POST /api/users/register
GET  /api/users/me
PATCH /api/users/me
POST /api/users/me/change-mobile
POST /api/users/me/change-email
```

---

## Build Order Summary

```
Phase 1 → DB models + seed data         (foundation)
Phase 2 → All FastAPI endpoints          (backend complete)
Phase 3 → Rate limiting + validation     (hardening)
Phase 4 → Integration testing            (verify everything)
Phase 5 → Real OTP providers             (production-ready backend)
Phase 6 → Frontend                       (user-facing)
Phase 7 → Deployment                     (live)
```
