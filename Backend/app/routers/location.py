from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app.database import get_db
from app.models.models import District, Taluka
from app.schemas.schemas import DistrictOut, TalukaOut

router = APIRouter(prefix="/districts", tags=["location"])


@router.get("", response_model=list[DistrictOut])
def list_districts(db: Session = Depends(get_db)):
    return db.query(District).order_by(District.name).all()


@router.get("/{district_id}/talukas", response_model=list[TalukaOut])
def list_talukas(district_id: int, db: Session = Depends(get_db)):
    if not db.query(District).filter(District.id == district_id).first():
        raise HTTPException(404, "District not found")
    return db.query(Taluka).filter(Taluka.district_id == district_id).order_by(Taluka.name).all()


taluka_router = APIRouter(prefix="/talukas", tags=["location"])


@taluka_router.get("/{taluka_id}", response_model=TalukaOut)
def get_taluka(taluka_id: int, db: Session = Depends(get_db)):
    taluka = db.query(Taluka).filter(Taluka.id == taluka_id).first()
    if not taluka:
        raise HTTPException(404, "Taluka not found")
    return taluka
