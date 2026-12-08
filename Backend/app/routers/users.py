import re

from fastapi import APIRouter, Depends, HTTPException, Request
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.database import get_db
from app.dependencies.auth import get_current_user
from app.limiter import limiter
from app.models.models import Gender, MaritalStatus, Profession, Taluka, User
from app.schemas.schemas import DuplicateCheck, ProfilePatch, Registration, UserOut
from app.utils.security import decode_token

router = APIRouter(prefix="/users", tags=["users"])


@router.post("/check-duplicate")
@limiter.limit("10/hour")
def check_duplicate(request: Request, payload: DuplicateCheck, db: Session = Depends(get_db)):
    db.query(User).filter(
        (User.mobile == payload.mobile) | (User.email == str(payload.email).lower())
    ).first()
    return {"message": "Availability will be confirmed during verification"}


@router.post("/register", response_model=UserOut, status_code=201)
@limiter.limit("5/hour")
def register(request: Request, payload: Registration, db: Session = Depends(get_db)):
    try:
        mobile_claim = decode_token(payload.mobile_verification_token)
        email_claim = decode_token(payload.email_verification_token)
        if mobile_claim.get("purpose") != "mobile_verify" or mobile_claim.get("sub") != payload.mobile:
            raise ValueError()
        if email_claim.get("purpose") != "email_verify" or email_claim.get("sub") != str(payload.email).lower():
            raise ValueError()
        gender = Gender(payload.gender)
        marital_status = MaritalStatus(payload.marital_status)
        profession = Profession(payload.profession)
    except Exception:
        raise HTTPException(400, "Invalid verification or registration field")

    taluka = db.query(Taluka).filter(Taluka.id == payload.taluka_id).first()
    if not taluka or taluka.district_id != payload.district_id:
        raise HTTPException(400, "Taluka does not belong to selected district")

    if db.query(User).filter((User.mobile == payload.mobile) | (User.email == str(payload.email).lower())).first():
        raise HTTPException(409, "Mobile or email already registered")

    user = User(
        full_name=payload.full_name,
        age=payload.age,
        gender=gender,
        marital_status=marital_status,
        mobile=payload.mobile,
        email=str(payload.email).lower(),
        profession=profession,
        address=payload.address,
        district_id=payload.district_id,
        taluka_id=payload.taluka_id,
        is_disaster_affected=taluka.is_disaster_affected,
        mobile_verified=True,
        email_verified=True,
    )
    try:
        db.add(user)
        db.commit()
        db.refresh(user)
        return user
    except IntegrityError:
        db.rollback()
        raise HTTPException(409, "Mobile or email already registered")


@router.get("/me", response_model=UserOut)
def get_profile(user: User = Depends(get_current_user)):
    return user


@router.patch("/me", response_model=UserOut)
def patch_profile(
    payload: ProfilePatch,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    for field, value in payload.model_dump(exclude_unset=True).items():
        if field in {"gender", "marital_status", "profession"}:
            enum_cls = {"gender": Gender, "marital_status": MaritalStatus, "profession": Profession}[field]
            try:
                value = enum_cls(value)
            except ValueError:
                raise HTTPException(422, f"Invalid {field}")
        setattr(user, field, value)
    db.commit()
    db.refresh(user)
    return user
