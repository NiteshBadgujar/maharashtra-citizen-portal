import hashlib
import hmac
import secrets
from datetime import datetime, timedelta, timezone

from jose import jwt

from app.config import (
    JWT_SESSION_EXPIRE_HOURS,
    JWT_VERIFY_EXPIRE_MINUTES,
    SECRET_KEY,
)

ALGORITHM = "HS256"


def generate_otp() -> str:
    return f"{secrets.randbelow(900000) + 100000:06d}"


def hash_otp(otp: str) -> str:
    return hmac.new(SECRET_KEY.encode(), otp.encode(), hashlib.sha256).hexdigest()


def create_token(subject: str, purpose: str, expires_delta: timedelta) -> str:
    now = datetime.now(timezone.utc)
    payload = {"sub": subject, "purpose": purpose, "iat": now, "exp": now + expires_delta}
    return jwt.encode(payload, SECRET_KEY, algorithm=ALGORITHM)


def create_verification_token(target: str, purpose: str) -> str:
    return create_token(target, purpose, timedelta(minutes=JWT_VERIFY_EXPIRE_MINUTES))


def create_session_token(user_id: str) -> str:
    return create_token(user_id, "session", timedelta(hours=JWT_SESSION_EXPIRE_HOURS))


def decode_token(token: str) -> dict:
    return jwt.decode(token, SECRET_KEY, algorithms=[ALGORITHM])
