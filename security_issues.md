# Maharashtra Relief Portal: Security Issues and Fixes

Based on a code reading of `portal.zip`. The fixes below are not applied or tested.
**OTP dev mode is kept as it is**, as requested. While it is on, real users receive no OTP, and anyone who can read the server logs can log in as them. Do not open the portal to the public in this state.

## Summary

| # | Issue | Severity |
|---|---|---|
| 1 | No rate limiting | Critical |
| 2 | No OTP resend limit | Critical |
| 3 | Known fallback `SECRET_KEY` | Critical |
| 4 | Database files with personal data in the project | Critical |
| 5 | Registered accounts can be discovered | High |
| 6 | OTP attempt counter can be raced | High |
| 7 | Weak OTP hashing | High |
| 8 | Token stored in `localStorage` | High |
| 9 | Profile update is not properly validated | High |
| 10 | No HTTPS enforcement or HSTS | High |
| 11 | API docs are public | Medium |
| 12 | Logout does not revoke the token | Medium |
| 13 | Default database password and open port | Medium |
| 14 | OTP target is barely validated | Medium |
| 15 | No security logging | Medium |
| 16 | Security headers missing on the frontend | Medium |

## Critical

### 1. No rate limiting
`slowapi` is set up in `main.py`, but no endpoint uses it. Attackers can flood OTP requests and keep guessing codes.

**Fix:** create `app/limiter.py`:
```python
from slowapi import Limiter
from slowapi.util import get_remote_address

limiter = Limiter(key_func=get_remote_address)
```
Import this `limiter` in `main.py` and the routers. Each limited function needs a `request: Request` argument:
```python
@router.post("/send-otp")
@limiter.limit("3/15minutes")
def send_otp(request: Request, payload: SendOTP, db: Session = Depends(get_db)):
```
| Endpoint | Limit |
|---|---|
| `/auth/send-otp` | 3 per 15 min (registration calls it twice, so use at least 6) |
| `/auth/login` | 5 per 15 min |
| `/auth/verify-otp`, `/auth/login/verify` | 10 per 15 min |
| `/users/register` | 5 per hour |
| `/users/check-duplicate` | 10 per hour |

Behind a proxy, configure trusted proxy headers, or all users will share one IP.

### 2. No OTP resend limit
`resend_count` is always 1 and never checked. Each new OTP also gives 5 fresh guesses.

**Fix:** in `OTPService.create`, before creating the code:
```python
recent = db.query(OTPLog).filter(
    OTPLog.target == target,
    OTPLog.created_at > datetime.utcnow() - timedelta(minutes=15),
).count()
if recent >= 3:
    raise HTTPException(429, "Too many requests. Try again later.")
```

### 3. Known fallback `SECRET_KEY`
If the variable is missing, tokens are signed with a string that is in the source. Anyone with it can forge them.

**Fix:** in `config.py`:
```python
SECRET_KEY = os.getenv("SECRET_KEY", "")
if len(SECRET_KEY) < 32 or SECRET_KEY.startswith(("change-this", "replace-with")):
    raise RuntimeError("Set a strong SECRET_KEY")
```
Generate one with `python -c "import secrets; print(secrets.token_urlsafe(48))"`.

### 4. Database files with personal data
`Backend/relief.db` holds a registered user (name, mobile, email) and OTP history. There is also a `relief.db` in the root.

**Fix:** keep both out of uploads and deployments. The `.gitignore` seen is inside `Backend/`, so add `*.db` to a root `.gitignore` too. If either was already pushed to Git, remove it from the history. Start production with an empty database.

## High

### 5. Registered accounts can be discovered
`/auth/login` returns an error for unknown users and success for known ones. `/users/check-duplicate` answers directly.

**Fix:** return the same response from login in both cases:
```python
if user:
    otp, _ = OTPService.create(db, identifier, OTPPurpose.login)
    # existing delivery / dev mode print
return {"message": "If an account exists, an OTP has been sent"}
```
Apply the resend limit to known and unknown identifiers alike. For `check-duplicate`, add a CAPTCHA, or remove it and report duplicates only after OTP verification.

### 6. OTP attempt counter can be raced
`attempts` is read, then written. Parallel requests can get more than 5 guesses.

**Fix:** increment in one database statement before comparing:
```python
changed = db.query(OTPLog).filter(
    OTPLog.id == record.id, OTPLog.attempts < 5, OTPLog.is_used.is_(False)
).update({OTPLog.attempts: OTPLog.attempts + 1}, synchronize_session=False)
db.commit()
if not changed:
    return False
```
Remove the old `record.attempts += 1` block.

### 7. Weak OTP hashing
Plain SHA-256 of a 6-digit code can be reversed quickly if the database leaks.

**Fix:** use a keyed hash and a constant-time comparison:
```python
# security.py
import hmac
def hash_otp(otp: str) -> str:
    return hmac.new(SECRET_KEY.encode(), otp.encode(), hashlib.sha256).hexdigest()

# otp_service.py
if not hmac.compare_digest(record.otp_hash, hash_otp(raw_otp)):
```

### 8. Token stored in `localStorage`
Any injected script can read it.

**Fix:** set it as a cookie at login, and read the cookie in `get_current_user`:
```python
response.set_cookie("session", token, httponly=True, secure=True,
                    samesite="strict", max_age=86400)
```
Use `credentials: 'include'` in `fetch`, remove the `localStorage` calls, and add a logout endpoint that deletes the cookie. Keep frontend and API on the same site, and check the `Origin` header on POST and PATCH.

### 9. Profile update is not properly validated
`PATCH /users/me` accepts a raw `dict`. A text `age` causes a server error, and name and address have no length limits.

**Fix:**
```python
class ProfilePatch(BaseModel):
    model_config = {"extra": "forbid"}
    full_name: str | None = Field(None, min_length=2, max_length=150)
    age: int | None = Field(None, ge=5, le=120)
    gender: Gender | None = None
    marital_status: MaritalStatus | None = None
    profession: Profession | None = None
    address: str | None = Field(None, min_length=2, max_length=2000)
```
Run `clean_text` on name and address, reject `null`, and apply `payload.model_dump(exclude_unset=True)`.

### 10. No HTTPS enforcement or HSTS
**Fix:** serve only over HTTPS, redirect HTTP, and add:
```python
response.headers["Strict-Transport-Security"] = "max-age=31536000"
```

## Medium

### 11. API docs are public
**Fix:** `FastAPI(docs_url=None, redoc_url=None, openapi_url=None)` in production.

### 12. Logout does not revoke the token
A copied token works for up to 24 hours.
**Fix:** store a `token_version` on the user, put it in the token, check it on each request, and increase it on logout.

### 13. Default database password and open port
`docker-compose.yml` uses `change-me` and publishes port 5432.
**Fix:** use `POSTGRES_PASSWORD: ${POSTGRES_PASSWORD}` and remove `ports`, or bind to `127.0.0.1:5432:5432`.

### 14. OTP target is barely validated
Any text containing `@` is accepted.
**Fix:** validate with `EmailStr` or the mobile pattern, and match it to the purpose.

### 15. No security logging
**Fix:** log OTP requests, failed attempts, logins and rate limit hits, with mobile and email masked.

### 16. Security headers missing on the frontend
The headers in `main.py` cover API responses only, not the React pages.
**Fix:** set CSP, `X-Frame-Options`, `nosniff` and HSTS at the frontend host, then test the pages.

## Also before launch (not security bugs)
- Move from SQLite to PostgreSQL and create Alembic migrations.
- Set `VITE_API_URL` and `FRONTEND_ORIGIN` to the real addresses, then rebuild the frontend.
- Set up database backups.
- Publish a privacy notice and check your duties under India's DPDP law.
- If this is not an authorised government project, say clearly on the site that it is not an official portal.

## Not checked
Dependency vulnerabilities were not scanned, and the running app was not tested.
