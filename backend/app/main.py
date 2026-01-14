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
    db.commit()
    db.close()
    return {"message": "Seeding complete", "added": added}

@app.get("/migrate_phone")
def migrate_phone():
    from sqlalchemy import text
    from .database import engine
    with engine.connect() as conn:
        try:
            conn.execute(text("ALTER TABLE posts ADD COLUMN phone VARCHAR"))
            conn.commit()
            return {"message": "Migration successful: Added phone column"}
        except Exception as e:
            return {"message": f"Migration failed (maybe column exists): {e}"}

import httpx
from fastapi.responses import StreamingResponse

@app.get("/proxy/image/{file_id}")
async def proxy_telegram_image(file_id: str):
    from .config import settings
    
    async with httpx.AsyncClient() as client:
        # 1. Get File Path
        res = await client.get(f"https://api.telegram.org/bot{settings.BOT_TOKEN}/getFile?file_id={file_id}")
        if res.status_code != 200:
             return {"error": "Telegram Error"}
        
        file_path = res.json()['result']['file_path']
        
        # 2. Stream content
        file_url = f"https://api.telegram.org/file/bot{settings.BOT_TOKEN}/{file_path}"
        
        async def iterfile():
            async with httpx.AsyncClient() as req:
                async with req.stream("GET", file_url) as r:
                    async for chunk in r.aiter_bytes():
                        yield chunk
                        
        return StreamingResponse(iterfile(), media_type="image/jpeg")
