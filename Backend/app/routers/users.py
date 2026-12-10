import os
import uuid

from fastapi import APIRouter, Depends, File, Form, HTTPException, Request, UploadFile
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.database import get_db
from app.dependencies.auth import get_current_user
from app.limiter import limiter
from app.models.models import Gender, MaritalStatus, Profession, Taluka, User
from app.schemas.schemas import ProfilePatch, Registration, UserOut
from app.utils.security import hash_password

router = APIRouter(prefix="/users", tags=["users"])
MAX_PROOF_SIZE = 5 * 1024 * 1024
PROOF_SIGNATURES = {
    ".pdf": (b"%PDF-",),
    ".jpg": (b"\xff\xd8\xff",),
    ".jpeg": (b"\xff\xd8\xff",),
    ".png": (b"\x89PNG\r\n\x1a\n",),
}


@router.post("/register", response_model=UserOut, status_code=201)
@limiter.limit("5/hour")
async def register(
    request: Request,
    full_name: str = Form(...),
    age: int = Form(...),
    gender: str = Form(...),
    marital_status: str = Form(...),
    mobile: str = Form(...),
    email: str = Form(...),
    password: str = Form(...),
    profession: str = Form(...),
    address: str = Form(...),
    district_id: int = Form(...),
    taluka_id: int = Form(...),
    proof_of_address: UploadFile = File(...),
    db: Session = Depends(get_db),
):
    try:
        payload = Registration(
            full_name=full_name, age=age, gender=gender, marital_status=marital_status,
            mobile=mobile, email=email, password=password, profession=profession,
            address=address, district_id=district_id, taluka_id=taluka_id,
        )
        gender_value = Gender(payload.gender)
        marital_status_value = MaritalStatus(payload.marital_status)
        profession_value = Profession(payload.profession)
    except ValueError as error:
        raise HTTPException(422, "Invalid registration field") from error

    extension = os.path.splitext(proof_of_address.filename or "")[1].lower()
    signatures = PROOF_SIGNATURES.get(extension)
    if not signatures or proof_of_address.content_type not in {"application/pdf", "image/jpeg", "image/png"}:
        raise HTTPException(415, "Upload proof of address as a PDF, JPG, or PNG file")
    proof_bytes = await proof_of_address.read(MAX_PROOF_SIZE + 1)
    if len(proof_bytes) > MAX_PROOF_SIZE:
        raise HTTPException(413, "Proof of address must be 5 MB or smaller")
    if not any(proof_bytes.startswith(signature) for signature in signatures):
        raise HTTPException(415, "The uploaded file does not match its file type")

    taluka = db.query(Taluka).filter(Taluka.id == payload.taluka_id).first()
    if not taluka or taluka.district_id != payload.district_id:
        raise HTTPException(400, "Taluka does not belong to selected district")

    if db.query(User).filter((User.mobile == payload.mobile) | (User.email == str(payload.email).lower())).first():
        raise HTTPException(409, "Mobile or email already registered")

    upload_dir = os.path.join(os.path.dirname(__file__), "..", "..", "uploads", "address-proofs")
    upload_dir = os.path.abspath(upload_dir)
    os.makedirs(upload_dir, exist_ok=True)
    stored_name = f"{uuid.uuid4().hex}{extension}"
    proof_path = os.path.join(upload_dir, stored_name)
    with open(proof_path, "wb") as proof_file:
        proof_file.write(proof_bytes)

    user = User(
        full_name=payload.full_name,
        age=payload.age,
        gender=gender_value,
        marital_status=marital_status_value,
        mobile=payload.mobile,
        email=str(payload.email).lower(),
        password_hash=hash_password(payload.password),
        profession=profession_value,
        address=payload.address,
        proof_of_address_path=proof_path,
        district_id=payload.district_id,
        taluka_id=payload.taluka_id,
        is_disaster_affected=taluka.is_disaster_affected,
        mobile_verified=False,
        email_verified=False,
    )
    try:
        db.add(user)
        db.commit()
    except IntegrityError:
        db.rollback()
        os.remove(proof_path)
        raise HTTPException(409, "Mobile or email already registered")
    except Exception:
        db.rollback()
        os.remove(proof_path)
        raise
    db.refresh(user)
    return user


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
