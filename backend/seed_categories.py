import sys
import os

# Add current directory to path so we can import app
sys.path.append(os.getcwd())

from app.database import SessionLocal
from app import models

def seed():
    db = SessionLocal()
    categories = [
        "Electronics", 
        "Fashion", 
        "Home & Garden", 
        "Vehicles", 
        "Real Estate",
        "Services", 
        "Jobs",
        "Hobbies",
        "Other"
    ]

    print("Checking categories...")
    for cat_name in categories:
        exists = db.query(models.Category).filter(models.Category.name == cat_name).first()
        if not exists:
            print(f"Adding: {cat_name}")
            db.add(models.Category(name=cat_name, active=True))
        else:
            print(f"Skipping: {cat_name} (Exists)")

    db.commit()
    print("Seeding complete.")
    db.close()

if __name__ == "__main__":
    seed()
