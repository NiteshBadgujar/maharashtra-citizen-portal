import json
from pathlib import Path

from app.database import SessionLocal, engine, Base
from app.models.models import District, Taluka, User

Base.metadata.create_all(bind=engine)

seed_file = Path(__file__).parent / "seed_data" / "maharashtra.json"
with seed_file.open(encoding="utf-8") as file:
    districts_data = json.load(file)

with SessionLocal() as db:
    for district_data in districts_data:
        district = db.query(District).filter(District.name == district_data["name"]).first()
        if not district and district_data["name"] == "Chhatrapati Sambhajinagar":
            legacy_district = db.query(District).filter(District.name == "Osmanabad").first()
            if legacy_district and not db.query(User).filter(User.district_id == legacy_district.id).first():
                legacy_district.name = district_data["name"]
                district = legacy_district
        if not district:
            district = District(name=district_data["name"])
            db.add(district)
            db.flush()

        for taluka_data in district_data["talukas"]:
            taluka = db.query(Taluka).filter(
                Taluka.name == taluka_data["name"],
                Taluka.district_id == district.id,
            ).first()
            if taluka:
                taluka.is_disaster_affected = taluka_data.get("is_disaster_affected", False)
            else:
                db.add(Taluka(
                    name=taluka_data["name"],
                    district_id=district.id,
                    is_disaster_affected=taluka_data.get("is_disaster_affected", False),
                ))
    db.commit()

print("Seed complete")
