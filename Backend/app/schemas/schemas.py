import re
from pydantic import BaseModel, EmailStr, Field, field_validator


def clean_text(value: str) -> str:
    value = value.strip()
    if re.search(r"<[^>]*>|javascript:", value, re.I):
        raise ValueError("HTML or scripts are not allowed")
    return value


class DistrictOut(BaseModel):
    id: int
    name: str
    model_config = {"from_attributes": True}


class TalukaOut(BaseModel):
    id: int
    name: str
    district_id: int
    is_disaster_affected: bool
    model_config = {"from_attributes": True}


class SendOTP(BaseModel):
    target: str
    purpose: str


class VerifyOTP(BaseModel):
    target: str
    purpose: str
    otp: str = Field(pattern=r"^\d{6}$")


class Login(BaseModel):
    identifier: str


class PasswordLogin(BaseModel):
    identifier: str
    password: str = Field(min_length=1, max_length=128)


class LoginVerify(BaseModel):
    identifier: str
    otp: str = Field(pattern=r"^\d{6}$")


class Registration(BaseModel):
    full_name: str = Field(min_length=2, max_length=150)
    age: int = Field(ge=5, le=120)
    gender: str
    marital_status: str
    mobile: str
    email: EmailStr
    password: str = Field(min_length=8, max_length=128)
    profession: str
    address: str = Field(min_length=2, max_length=2000)
    district_id: int
    taluka_id: int

    @field_validator("full_name", "address")
    @classmethod
    def sanitize_text(cls, value: str) -> str:
        return clean_text(value)

    @field_validator("mobile")
    @classmethod
    def validate_mobile(cls, value: str) -> str:
        value = value.strip()
        if value.startswith("+91"):
            value = value[3:].strip()
        if not re.fullmatch(r"[6-9]\d{9}", value):
            raise ValueError("Invalid Indian mobile number")
        return value

    @field_validator("email")
    @classmethod
    def normalize_email(cls, value: EmailStr) -> str:
        return str(value).lower()

class UserOut(BaseModel):
    id: str
    full_name: str
    age: int
    gender: str
    marital_status: str
    mobile: str
    email: str
    profession: str
    address: str
    district_id: int
    taluka_id: int
    is_disaster_affected: bool
    has_proof_of_address: bool
    mobile_verified: bool
    email_verified: bool
    model_config = {"from_attributes": True}

    @field_validator("id", mode="before")
    @classmethod
    def serialize_uuid(cls, value):
        return str(value)


class ProfilePatch(BaseModel):
    model_config = {"extra": "forbid"}

    full_name: str | None = Field(None, min_length=2, max_length=150)
    age: int | None = Field(None, ge=5, le=120)
    gender: str | None = None
    marital_status: str | None = None
    profession: str | None = None
    address: str | None = Field(None, min_length=2, max_length=2000)

    @field_validator("full_name", "address")
    @classmethod
    def sanitize_text(cls, value: str | None) -> str | None:
        return clean_text(value) if value is not None else None
