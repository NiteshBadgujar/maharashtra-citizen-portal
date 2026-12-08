from datetime import datetime, timedelta, timezone
import hmac

from fastapi import HTTPException
from sqlalchemy.orm import Session

from app.config import OTP_EXPIRY_MINUTES
from app.models.models import OTPLog, OTPPurpose
from app.utils.security import generate_otp, hash_otp


class OTPService:
    @staticmethod
    def create(db: Session, target: str, purpose: OTPPurpose) -> tuple[str, OTPLog]:
        now = datetime.now(timezone.utc)

        recent_count = db.query(OTPLog).filter(
            OTPLog.target == target,
            OTPLog.created_at > now - timedelta(minutes=15),
        ).count()
        if recent_count >= 3:
            raise HTTPException(status_code=429, detail="Too many OTP requests. Try again later.")

        db.query(OTPLog).filter(
            OTPLog.target == target,
            OTPLog.purpose == purpose,
            OTPLog.is_used.is_(False),
        ).update({OTPLog.is_used: True}, synchronize_session=False)

        otp = generate_otp()
        record = OTPLog(
            target=target,
            purpose=purpose,
            otp_hash=hash_otp(otp),
            resend_count=1,
            expires_at=now + timedelta(minutes=OTP_EXPIRY_MINUTES),
        )
        db.add(record)
        db.commit()
        db.refresh(record)
        return otp, record

    @staticmethod
    def verify(db: Session, target: str, purpose: OTPPurpose, raw_otp: str) -> bool:
        now = datetime.now(timezone.utc)

        record = db.query(OTPLog).filter(
            OTPLog.target == target,
            OTPLog.purpose == purpose,
            OTPLog.is_used.is_(False),
        ).order_by(OTPLog.created_at.desc()).first()

        if not record:
            return False

        expires_at = record.expires_at
        if expires_at.tzinfo is None:
            expires_at = expires_at.replace(tzinfo=timezone.utc)
        else:
            expires_at = expires_at.astimezone(timezone.utc)

        if expires_at <= now:
            return False

        changed = db.query(OTPLog).filter(
            OTPLog.id == record.id,
            OTPLog.attempts < 5,
            OTPLog.is_used.is_(False),
        ).update({OTPLog.attempts: OTPLog.attempts + 1}, synchronize_session=False)
        db.commit()
        if not changed:
            return False

        if not hmac.compare_digest(record.otp_hash, hash_otp(raw_otp)):
            return False

        db.query(OTPLog).filter(OTPLog.id == record.id).update(
            {OTPLog.is_used: True}, synchronize_session=False
        )
        db.commit()
        return True
