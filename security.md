# Security Checklist — Maharashtra Relief Portal

## 1. OTP Security (Highest Priority)

### Generation
- [ ] Use Python's `secrets` module — NOT `random` (cryptographically secure)
  ```python
  # ✅ Correct
  otp = str(secrets.randbelow(900000) + 100000)

  # ❌ Never use this
  otp = str(random.randint(100000, 999999))
  ```
- [ ] OTP must always be 6 digits — pad with leading zeros if needed
- [ ] Generate and use OTP in one flow only — never expose it in API responses, logs, or error messages

### Storage
- [ ] Never store raw OTP in the database
- [ ] Hash OTP with SHA-256 before storing:
  ```python
  import hashlib
  otp_hash = hashlib.sha256(otp.encode()).hexdigest()
  ```
- [ ] Store only: `otp_hash`, `expires_at`, `is_used`, `attempts`, `resend_count`

### Expiry & Invalidation
- [ ] Set expiry to 5 minutes from creation (`expires_at = now + timedelta(minutes=5)`)
- [ ] Check `expires_at` on every verify attempt — reject if expired
- [ ] Mark `is_used = True` immediately after successful verification
- [ ] A used OTP must never be accepted again — check `is_used` before comparing
- [ ] When a new OTP is generated for the same target+purpose, invalidate all previous unused OTPs for that target+purpose

### Brute Force Protection
- [ ] Track `attempts` count in `otp_logs`
- [ ] Increment `attempts` on every failed verification attempt
- [ ] After 5 failed attempts: mark OTP as used/invalid, force user to request a new one
- [ ] After 3 resends: block resend for 15–30 minutes
- [ ] Never reveal whether an OTP was correct vs expired in the error message — use a generic message

---

## 2. Authentication & JWT

### Token Design
- [ ] Use short expiry for verification tokens (mobile/email verify): **10 minutes**
- [ ] Use reasonable expiry for session tokens: **24 hours**
- [ ] Sign JWT with a strong `SECRET_KEY` (minimum 32 random characters)
- [ ] Store `SECRET_KEY` only in `.env` — never hardcode in source
- [ ] Use `HS256` or `RS256` algorithm — never `none`
- [ ] Include `user_id`, `exp`, `iat` in payload — no sensitive info (no mobile, no email)

### Token Handling
- [ ] On the frontend, store JWT in memory or `httpOnly` cookie — **never localStorage**
  - localStorage is accessible by any JS on the page (XSS risk)
  - `httpOnly` cookies cannot be read by JavaScript at all
- [ ] Set cookie flags: `HttpOnly`, `Secure`, `SameSite=Strict`
- [ ] Invalidate old tokens on login from a new session (optional: token versioning)
- [ ] Verify JWT signature on every protected endpoint using the `get_current_user` dependency

### Account Enumeration Prevention
- [ ] On login, return the **same error message** whether the identifier is not registered OR the OTP is wrong
  ```
  ❌ "Mobile number not registered"   → leaks account existence
  ❌ "Wrong OTP"                       → leaks account existence
  ✅ "Invalid credentials"             → safe generic message
  ```
- [ ] `check-duplicate` endpoint is meant for registration only — do not expose it on the login route

---

## 3. Input Validation & Sanitization

### Server-Side (Never Trust the Client)
- [ ] Validate all inputs in Pydantic schemas — not just frontend
- [ ] Mobile number: enforce `^[6-9]\d{9}$` regex (10 digits, starts with 6–9)
- [ ] Strip `+91` prefix if present before validation
- [ ] Email: validate format, convert to lowercase before storing
- [ ] Age: integer, range 5–120 — reject negatives and unrealistic values
- [ ] Enum fields (gender, marital_status, profession): reject any value not in the allowed set
- [ ] Confirm `taluka_id` belongs to the submitted `district_id` — server-side check
- [ ] Sanitize `full_name` and `address` — no HTML, no script tags
- [ ] Never trust `is_disaster_affected` from the client alone — cross-check against the taluka's classification in the DB

### SQL Injection Prevention
- [ ] Use SQLAlchemy ORM for all queries — never raw string interpolation
  ```python
  # ✅ Correct — parameterised
  db.query(User).filter(User.mobile == mobile).first()

  # ❌ Never do this
  db.execute(f"SELECT * FROM users WHERE mobile = '{mobile}'")
  ```
- [ ] Never build dynamic SQL from user input

### File Upload Safety (Future)
- [ ] If you add Aadhaar document upload later: validate file type (MIME, not just extension), scan for malware, store outside web root

---

## 4. Rate Limiting

### Critical Endpoints to Protect

| Endpoint | Limit | Window |
|----------|-------|--------|
| `POST /api/auth/send-otp` | 3 requests | 15 minutes per IP |
| `POST /api/auth/verify-otp` | 10 requests | 15 minutes per IP |
| `POST /api/auth/login` | 5 requests | 15 minutes per IP |
| `POST /api/auth/login/verify` | 10 requests | 15 minutes per IP |
| `POST /api/users/register` | 5 requests | 1 hour per IP |
| `POST /api/users/check-duplicate` | 10 requests | 1 hour per IP |

- [ ] Use `slowapi` with FastAPI (wraps `limits` library)
- [ ] Use IP + endpoint as the rate-limit key
- [ ] Return `429 Too Many Requests` with a `Retry-After` header
- [ ] Do not reveal the exact limit or remaining count in error responses

---

## 5. Database Security

### Sensitive Fields
- [ ] Mobile and email must be indexed for fast lookup (also mark `unique=True`)
- [ ] UUIDs as primary keys for users — not auto-increment integers
  - Auto-increment IDs are enumerable: attacker can probe `/users/1`, `/users/2`, etc.
  - UUIDs are unguessable
- [ ] Never return `otp_hash`, `password`, or internal IDs in API responses

### Aadhaar (For Future Implementation)
- [ ] Encrypt Aadhaar numbers at rest using AES-256 before storing
- [ ] Never store full Aadhaar in plaintext
- [ ] Mask Aadhaar in profile responses: show only last 4 digits (`XXXX-XXXX-1234`)
- [ ] Follow UIDAI guidelines for Aadhaar data handling

### Connection Security
- [ ] Use connection pooling (SQLAlchemy built-in)
- [ ] Set a strong DB password — never use default `postgres/postgres`
- [ ] Do not expose PostgreSQL port publicly — keep it on the internal Docker network only
- [ ] Rotate DB credentials if compromised

---

## 6. API & Network Security

### HTTPS
- [ ] HTTPS is mandatory in production — OTPs travel over the network; HTTP is not acceptable
- [ ] Redirect all HTTP traffic to HTTPS
- [ ] Use TLS 1.2 or above — disable older versions

### CORS
- [ ] Configure CORS to allow only your frontend domain — not `*`
  ```python
  # ✅ Correct
  allow_origins=["https://your-frontend-domain.com"]

  # ❌ Never in production
  allow_origins=["*"]
  ```
- [ ] Only allow `GET`, `POST`, `PATCH` methods as needed — not `PUT`, `DELETE`, `OPTIONS` unless required

### Headers
- [ ] Add security headers to all responses:
  ```
  X-Content-Type-Options: nosniff
  X-Frame-Options: DENY
  Content-Security-Policy: default-src 'self'
  Strict-Transport-Security: max-age=31536000; includeSubDomains
  ```
- [ ] Use a middleware like `secure` (Python package) or set headers manually

### Error Responses
- [ ] Never expose internal error details, stack traces, or SQL errors to the client
- [ ] Log full errors server-side, return only generic messages to the client:
  ```
  ✅ "An error occurred. Please try again."
  ❌ "sqlalchemy.exc.IntegrityError: duplicate key value..."
  ```
- [ ] Use a global exception handler in FastAPI for unhandled errors

---

## 7. Environment & Secrets Management

- [ ] All secrets go in `.env` — never hardcode in source code
- [ ] Add `.env` to `.gitignore` — verify it is not committed
- [ ] Keep a `.env.example` with placeholder values for teammates
- [ ] Required secrets to protect:
  ```
  DATABASE_URL
  SECRET_KEY           (JWT signing key)
  TWILIO_AUTH_TOKEN
  SMTP_PASSWORD
  ```
- [ ] In production, use the hosting provider's secret manager (Railway variables, Render env vars) — not a plain `.env` file on the server
- [ ] Rotate `SECRET_KEY` if ever exposed — this invalidates all existing JWTs (force re-login)
- [ ] Never log the values of these secrets

---

## 8. Duplicate & Race Condition Prevention

### Duplicate Registration
- [ ] `mobile` and `email` columns have `UNIQUE` constraint in the DB — this is the last line of defence
- [ ] Check duplicates explicitly before sending OTP — do not let users go through the OTP flow just to find out at the end
- [ ] Use DB-level unique constraint AND application-level check — both

### Race Condition on Registration
- [ ] Two users submitting with the same mobile simultaneously can bypass an application-level check
- [ ] The DB unique constraint will catch this — wrap `register` in a try/except for `IntegrityError`:
  ```python
  try:
      db.add(new_user)
      db.commit()
  except IntegrityError:
      db.rollback()
      raise HTTPException(409, "Mobile or email already registered")
  ```

---

## 9. Logging & Monitoring (What to Log, What Not to Log)

### Log These (Server-Side Only)
- [ ] All OTP send events: timestamp, target (masked), purpose
- [ ] All failed OTP verifications: timestamp, target (masked), attempt count
- [ ] All registrations: user UUID, timestamp (not personal details)
- [ ] All logins: user UUID, timestamp, IP
- [ ] All rate limit violations: IP, endpoint, timestamp
- [ ] All `IntegrityError` or registration conflicts

### Never Log These
- [ ] Raw OTP values — not even in debug mode
- [ ] JWT tokens
- [ ] Full mobile numbers or email addresses in plain text in logs
- [ ] Aadhaar numbers
- [ ] Mask sensitive values: `98765*****` or `ni****@gmail.com`

---

## 10. Frontend Security

- [ ] Store JWT in `httpOnly` cookie — not `localStorage`, not `sessionStorage`
- [ ] Never send JWT in URL query parameters
- [ ] Clear JWT on logout (delete cookie)
- [ ] Implement OTP input as a 6-digit code input — disable paste if needed to prevent autofill exploits
- [ ] Add OTP resend timer on the frontend (60 seconds) so users can't spam resend
- [ ] Disable the submit button after first click until response arrives — prevents double-submission
- [ ] Show generic error messages — never show raw API error responses to the user

---

## 11. Security Checklist Before Going Live

- [ ] `DEV_MODE = false` — OTPs go to real mobile/email, not console
- [ ] HTTPS configured and working
- [ ] CORS set to production frontend domain only
- [ ] Rate limiting tested and active
- [ ] `.env` not in repository
- [ ] DB not exposed publicly (port closed)
- [ ] All endpoints returning generic errors (no stack traces)
- [ ] Security headers present on all responses
- [ ] JWT secret is at least 32 random characters
- [ ] OTP hash verified — raw OTP nowhere in DB
- [ ] Aadhaar handling discussed and compliant plan in place (before enabling)
- [ ] Tested duplicate registration — both DB constraint and application check work
- [ ] Tested expired OTP — returns error, not success
- [ ] Tested exceeded OTP attempts — OTP invalidated correctly
- [ ] Tested rate limiting — 429 returned after threshold
