from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from .database import engine, Base
from .routes import users, posts, admin, upload
from .config import settings

# Create DB tables
Base.metadata.create_all(bind=engine)

app = FastAPI(title="Marketplace API")

# CORS
origins = [
    "*", # Allow all for now, in prod specify frontend URL
]

app.add_middleware(
    CORSMiddleware,
    allow_origins=origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Include Routers
app.include_router(users.router)
app.include_router(posts.router)
app.include_router(admin.router)
app.include_router(upload.router)

from fastapi.staticfiles import StaticFiles
import os
os.makedirs("static/images", exist_ok=True)
app.mount("/static", StaticFiles(directory="static"), name="static")

@app.get("/")
def read_root():
    return {"message": "Welcome to Marketplace API"}

@app.get("/seed_db")
def seed_db():
    from .database import SessionLocal
    from . import models
    db = SessionLocal()
    categories = [
        "Electronics", "Fashion", "Home & Garden", "Vehicles", 
        "Real Estate", "Services", "Jobs", "Hobbies", "Other"
    ]
    added = []
    for cat_name in categories:
        exists = db.query(models.Category).filter(models.Category.name == cat_name).first()
        if not exists:
            db.add(models.Category(name=cat_name, active=True))
            added.append(cat_name)
    
    db.commit()
    db.close()
    return {"message": "Seeding complete", "added": added}
