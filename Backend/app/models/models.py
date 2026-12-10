import enum
import uuid
from datetime import datetime

from sqlalchemy import Boolean, DateTime, Enum, ForeignKey, Integer, String, Text, UniqueConstraint
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database import Base


class Gender(str, enum.Enum):
    Male = "Male"
    Female = "Female"
    Other = "Other"


class MaritalStatus(str, enum.Enum):
    Married = "Married"
    Unmarried = "Unmarried"


class Profession(str, enum.Enum):
    Student = "Student"
    Employee = "Employee"
    Farmer = "Farmer"
    Other = "Other"


class OTPPurpose(str, enum.Enum):
    mobile_verify = "mobile_verify"
    email_verify = "email_verify"
    login = "login"


class District(Base):
    __tablename__ = "districts"

    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(String(100), unique=True, nullable=False)
    talukas: Mapped[list["Taluka"]] = relationship(back_populates="district")


class Taluka(Base):
    __tablename__ = "talukas"

    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(String(100), nullable=False)
    district_id: Mapped[int] = mapped_column(ForeignKey("districts.id"), nullable=False)
    is_disaster_affected: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    district: Mapped["District"] = relationship(back_populates="talukas")


class User(Base):
    __tablename__ = "users"

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    full_name: Mapped[str] = mapped_column(String(150), nullable=False)
    age: Mapped[int] = mapped_column(Integer, nullable=False)
    gender: Mapped[Gender] = mapped_column(Enum(Gender), nullable=False)
    marital_status: Mapped[MaritalStatus] = mapped_column(Enum(MaritalStatus), nullable=False)
    mobile: Mapped[str] = mapped_column(String(10), unique=True, index=True, nullable=False)
    email: Mapped[str] = mapped_column(String(255), unique=True, index=True, nullable=False)
    password_hash: Mapped[str | None] = mapped_column(String(255), nullable=True)
    profession: Mapped[Profession] = mapped_column(Enum(Profession), nullable=False)
    address: Mapped[str] = mapped_column(Text, nullable=False)
    proof_of_address_path: Mapped[str | None] = mapped_column(String(500), nullable=True)
    district_id: Mapped[int] = mapped_column(ForeignKey("districts.id"), nullable=False)
    taluka_id: Mapped[int] = mapped_column(ForeignKey("talukas.id"), nullable=False)
    is_disaster_affected: Mapped[bool] = mapped_column(Boolean, nullable=False)
    mobile_verified: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    email_verified: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    last_login: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=datetime.utcnow, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=datetime.utcnow, onupdate=datetime.utcnow, nullable=False)

    @property
    def has_proof_of_address(self) -> bool:
        return bool(self.proof_of_address_path)


class OTPLog(Base):
    __tablename__ = "otp_logs"

    id: Mapped[int] = mapped_column(primary_key=True)
    target: Mapped[str] = mapped_column(String(255), nullable=False, index=True)
    purpose: Mapped[OTPPurpose] = mapped_column(Enum(OTPPurpose), nullable=False)
    otp_hash: Mapped[str] = mapped_column(String(64), nullable=False)
    attempts: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    resend_count: Mapped[int] = mapped_column(Integer, default=1, nullable=False)
    is_used: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=datetime.utcnow, nullable=False)
