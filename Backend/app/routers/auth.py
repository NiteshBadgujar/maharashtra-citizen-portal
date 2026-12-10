import re

from fastapi import APIRouter, Depends, HTTPException, Request, Response
from sqlalchemy.orm import Session

from app.config import DEV_MODE, COOKIE_SECURE, JWT_SESSION_EXPIRE_HOURS
from app.database import get_db
from app.limiter import limiter
from app.models.models import OTPPurpose, User
from app.schemas.schemas import Login, LoginVerify, PasswordLogin, SendOTP, VerifyOTP
from app.services.otp_service import OTPService
from app.utils.security import create_session_token, create_verification_token, verify_password

router = APIRouter(prefix="/auth", tags=["auth"])


def normalize_target(target: str) -> str:
    target = target.strip()
    if re.fullmatch(r"[6-9]\d{9}", target):
        return target
    target = target.lower()
    if not re.fullmatch(r"[^\s@]+@[^\s@]+\.[^\s@]+", target):
        raise HTTPException(422, "Invalid target")
    return target


@router.post("/send-otp")
@limiter.limit("6/15minutes")
def send_otp(request: Request, payload: SendOTP, db: Session = Depends(get_db)):
    try:
        purpose = OTPPurpose(payload.purpose)
    except ValueError:
        raise HTTPException(422, "Invalid OTP purpose")

    target = normalize_target(payload.target)
    otp, _ = OTPService.create(db, target, purpose)
    if DEV_MODE:
        print(f"DEV OTP for {target}: {otp}")
    return {"message": "If the target is valid, an OTP has been sent"}


@router.post("/verify-otp")
@limiter.limit("10/15minutes")
def verify_otp(request: Request, payload: VerifyOTP, db: Session = Depends(get_db)):
    try:
        purpose = OTPPurpose(payload.purpose)
    except ValueError:
        raise HTTPException(422, "Invalid OTP purpose")

    target = normalize_target(payload.target)
    if not OTPService.verify(db, target, purpose, payload.otp):
        raise HTTPException(400, "Invalid credentials")
    return {"verification_token": create_verification_token(target, payload.purpose)}


@router.post("/login")
@limiter.limit("5/15minutes")
def login(request: Request, payload: Login, db: Session = Depends(get_db)):
    identifier = normalize_target(payload.identifier)
    user = db.query(User).filter((User.mobile == identifier) | (User.email == identifier)).first()

    if user:
        otp, _ = OTPService.create(db, identifier, OTPPurpose.login)
        if DEV_MODE:
            print(f"DEV OTP for {identifier}: {otp}")
    else:
        OTPService.create(db, identifier, OTPPurpose.login)

    return {"message": "If an account exists, an OTP has been sent"}


@router.post("/login/verify")
@limiter.limit("10/15minutes")
def login_verify(request: Request, payload: LoginVerify, response: Response, db: Session = Depends(get_db)):
    identifier = normalize_target(payload.identifier)
    user = db.query(User).filter((User.mobile == identifier) | (User.email == identifier)).first()
    if not user or not OTPService.verify(db, identifier, OTPPurpose.login, payload.otp):
        raise HTTPException(400, "Invalid credentials")

    token = create_session_token(str(user.id))
    response.set_cookie(
        "session",
        token,
        httponly=True,
        secure=COOKIE_SECURE,
        samesite="strict",
        max_age=JWT_SESSION_EXPIRE_HOURS * 3600,
        path="/",
    )
    return {"message": "Login successful"}


@router.post("/password-login")
@limiter.limit("5/15minutes")
def password_login(request: Request, payload: PasswordLogin, response: Response, db: Session = Depends(get_db)):
    identifier = normalize_target(payload.identifier)
    user = db.query(User).filter((User.mobile == identifier) | (User.email == identifier)).first()
    if not user or not user.password_hash or not verify_password(payload.password, user.password_hash):
        raise HTTPException(400, "Invalid credentials")

    token = create_session_token(str(user.id))
    response.set_cookie(
        "session",
        token,
        httponly=True,
        secure=COOKIE_SECURE,
        samesite="strict",
        max_age=JWT_SESSION_EXPIRE_HOURS * 3600,
        path="/",
    )
    return {"message": "Login successful"}


@router.post("/logout")
def logout(response: Response):
    response.delete_cookie("session", path="/")
    return {"message": "Logged out"}
