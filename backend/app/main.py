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

@app.get("/migrate_payment")
def migrate_payment():
    from sqlalchemy import text
    from .database import engine
    with engine.connect() as conn:
        try:
            conn.execute(text("ALTER TABLE posts ADD COLUMN payment_screenshot VARCHAR"))
            conn.commit()
            return {"message": "Migration successful: Added payment_screenshot column"}
        except Exception as e:
            return {"message": f"Migration failed (maybe column exists): {e}"}

@app.get("/migrate_seller_name")
def migrate_seller_name():
    from sqlalchemy import text
    from .database import engine
    with engine.connect() as conn:
        try:
            conn.execute(text("ALTER TABLE posts ADD COLUMN seller_name VARCHAR"))
            conn.commit()
            return {"message": "Migration successful: Added seller_name column"}
        except Exception as e:
            return {"message": f"Migration failed (maybe column exists): {e}"}

@app.get("/debug_schema")
def debug_schema():
    from sqlalchemy import text
    from .database import engine
    with engine.connect() as conn:
        try:
            # PRAGMA works for SQLite, use different query for Postgres if needed (information_schema)
            # Assuming SQLite for now based on file structure, but user might be on Postgres?
            # Let's try a generic approach or both.
            result = conn.execute(text("PRAGMA table_info(posts)"))
            columns = [row[1] for row in result]
            
            # If empty (Postgres?), try information_schema
            if not columns:
                result = conn.execute(text("SELECT column_name FROM information_schema.columns WHERE table_name = 'posts'"))
                columns = [row[0] for row in result]
                
            return {
                "table": "posts",
                "columns": columns,
                "has_seller_name": "seller_name" in columns
            }
        except Exception as e:
            return {"error": str(e)}

import httpx
from fastapi.responses import StreamingResponse

@app.get("/proxy/image/{file_id}")
async def proxy_telegram_image(file_id: str):
    from .config import settings
    from fastapi import HTTPException
    import logging
    
    logger = logging.getLogger("uvicorn")

    if not settings.BOT_TOKEN:
         logger.error("BOT_TOKEN is not set in settings!")
         raise HTTPException(status_code=500, detail="Server Configuration Error: BOT_TOKEN missing")

    async with httpx.AsyncClient() as client:
        # 1. Get File Path
        tg_api_url = f"https://api.telegram.org/bot{settings.BOT_TOKEN}/getFile?file_id={file_id}"
        # logger.info(f"Proxy requesting: {tg_api_url}") # Don't log token in prod usually, but file_id is safe-ish
        
        try:
            res = await client.get(tg_api_url)
        except Exception as e:
            logger.error(f"Failed to connect to Telegram API: {e}")
            raise HTTPException(status_code=502, detail="Telegram API Connection Failed")

        if res.status_code != 200:
             logger.error(f"Telegram API Error {res.status_code}: {res.text}")
             raise HTTPException(status_code=404, detail=f"Telegram Error: {res.text}")
        
        try:
            file_path = res.json()['result']['file_path']
        except KeyError:
             logger.error(f"Unexpected Telegram response: {res.text}")
             raise HTTPException(status_code=500, detail="Invalid Telegram Response")
        
        # 2. Stream content
        file_url = f"https://api.telegram.org/file/bot{settings.BOT_TOKEN}/{file_path}"
        
        async def iterfile():
            async with httpx.AsyncClient() as req:
                async with req.stream("GET", file_url) as r:
                    if r.status_code != 200:
                         logger.error(f"Failed to fetch file content: {r.status_code}")
                         return
                    async for chunk in r.aiter_bytes():
                        yield chunk
                        
        return StreamingResponse(iterfile(), media_type="image/jpeg")
