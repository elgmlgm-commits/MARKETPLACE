from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from .database import engine, Base
from .routes import users, posts, admin, upload
from .config import settings

# Create DB tables
Base.metadata.create_all(bind=engine)

app = FastAPI(title="Shoptera API")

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


from fastapi.responses import HTMLResponse, Response as FastAPIResponse

@app.get("/share/product/{post_id}/image")
async def share_product_image(post_id: int):
    """Dedicated OG image endpoint — downloads from Telegram synchronously with cache headers.
    Facebook/WhatsApp crawlers hit this; streaming proxy is too slow on cold starts."""
    from .database import SessionLocal
    from . import models
    from .config import settings
    from fastapi import HTTPException

    db = SessionLocal()
    post = db.query(models.Post).filter(models.Post.id == post_id).first()
    db.close()

    if not post or not post.images:
        raise HTTPException(status_code=404, detail="No image")

    imgs = post.images if isinstance(post.images, list) else []
    if not imgs:
        raise HTTPException(status_code=404, detail="No image")

    first = imgs[0]
    if first.startswith("http"):
        # Already a public URL — redirect
        from fastapi.responses import RedirectResponse
        return RedirectResponse(url=first)

    # file_id — fetch via Telegram API
    async with httpx.AsyncClient(timeout=20.0) as client:
        res = await client.get(
            f"https://api.telegram.org/bot{settings.BOT_TOKEN}/getFile?file_id={first}"
        )
        if res.status_code != 200:
            raise HTTPException(status_code=502, detail="Telegram API error")
        data = res.json()
        if not data.get("ok"):
            raise HTTPException(status_code=502, detail="Telegram file error")
        file_path = data["result"]["file_path"]
        file_url = f"https://api.telegram.org/file/bot{settings.BOT_TOKEN}/{file_path}"

        img_res = await client.get(file_url)
        if img_res.status_code != 200:
            raise HTTPException(status_code=502, detail="Failed to fetch image")

        content_type = img_res.headers.get("content-type", "image/jpeg")
        return FastAPIResponse(
            content=img_res.content,
            media_type=content_type,
            headers={
                "Cache-Control": "public, max-age=86400",
                "Access-Control-Allow-Origin": "*",
            },
        )


@app.get("/share/product/{post_id}", response_class=HTMLResponse)
def share_product(post_id: int):
    from .database import SessionLocal
    from . import models
    from .config import settings, get_bot_username

    db = SessionLocal()
    post = db.query(models.Post).filter(models.Post.id == post_id).first()
    db.close()

    backend_url = settings.BACKEND_URL
    bot_username = get_bot_username()
    deep_link = f"https://t.me/{bot_username}?startapp=product_{post_id}"

    if not post:
        return HTMLResponse(
            content=f'<html><body><script>window.location.replace("{deep_link}");</script></body></html>',
        )

    title = post.title or "Shoptera Listing"
    description = (post.description or "")[:200] or "Check out this listing on Shoptera"
    price = f"{post.price} ETB" if post.price else ""
    if price:
        description = f"{price} — {description}"

    # Use FRONTEND_URL for public-facing OG URLs so the Render backend URL is never exposed
    frontend_url = settings.FRONTEND_URL.rstrip("/")
    share_page_url = f"{frontend_url}/share/product/{post_id}"

    # Use the dedicated OG image endpoint (not the streaming proxy)
    has_image = bool(post.images and (post.images if isinstance(post.images, list) else []))
    image_url = f"{frontend_url}/share/product/{post_id}/image" if has_image else ""

    og_image_tags = ""
    if image_url:
        og_image_tags = f"""  <meta property="og:image" content="{image_url}" />
  <meta property="og:image:secure_url" content="{image_url}" />
  <meta property="og:image:type" content="image/jpeg" />"""

    html = f"""<!DOCTYPE html>
<html prefix="og: https://ogp.me/ns#">
<head>
  <meta charset="utf-8" />
  <title>{title}</title>
  <meta name="description" content="{description}" />

  <!-- Open Graph -->
  <meta property="og:type" content="website" />
  <meta property="og:url" content="{share_page_url}" />
  <meta property="og:title" content="{title}" />
  <meta property="og:description" content="{description}" />
{og_image_tags}
  <meta property="og:site_name" content="Shoptera" />
</head>
<body>
  <p>Opening listing... <a href="{deep_link}">Click here</a> to open in Telegram.</p>
  <!-- JS redirect only — http-equiv would cause Facebook to follow and read Telegram's OG tags -->
  <script>window.location.replace("{deep_link}");</script>
</body>
</html>"""

    return HTMLResponse(content=html)


@app.get("/seed_db")
def seed_db():
    from .database import SessionLocal
    from . import models
    db = SessionLocal()

    # Grouped categories: { "Parent (emoji)": ["Child1", "Child2", ...] }
    grouped = {
        "Phones & Tablets|📱": [
            "Mobile Phones", "Tablets", "Phone Accessories", "Chargers & Cables",
        ],
        "Electronics|💻": [
            "Laptops", "Desktops", "Computers & Accessories", "TVs & Monitors",
            "Speakers & Headphones", "Cameras", "Game Consoles", "Printers",
            "Servers & Networking",
        ],
        "Vehicles|🚗": [
            "Cars", "Motorcycles", "Bajaj & Tuk-Tuk", "Spare Parts",
        ],
        "Clothing|👕": [
            "Men's Clothing", "Women's Clothing", "Kids' Clothing",
            "Shoes", "Traditional Clothing",
        ],
        "Beauty & Health|💄": [
            "Cosmetics & Makeup", "Skincare", "Perfumes", "Hair Products",
            "Health Supplements",
        ],
        "Home & Furniture|🏠": [
            "Sofas & Chairs", "Beds & Mattresses", "Tables & Desks",
            "Kitchen Items", "Home Appliances", "Curtains & Decor",
        ],
        "Baby & Kids|🍼": [
            "Baby Clothes", "Toys", "Strollers", "Diapers & Feeding",
        ],
        "Property|🏘️": [
            "Apartments for Rent", "Houses for Rent", "Rooms for Rent",
            "Houses for Sale", "Land for Sale", "Office Space",
        ],
        "Jobs|💼": [
            "Full-Time", "Part-Time", "Freelance", "Internship",
        ],
        "Services|🧰": [
            "Plumbing", "Electrical", "Cleaning", "Tutoring",
            "Delivery", "Beauty Services",
        ],
        "Food & Grocery|🛒": [
            "Homemade Food", "Spices & Coffee", "Fruits & Vegetables",
            "Baked Goods",
        ],
        "Sports & Fitness|⚽": [
            "Gym Equipment", "Sportswear", "Bicycles", "Football Gear",
        ],
        "Books & Stationery|📚": [
            "Textbooks", "Novels", "Office Supplies", "Art Supplies",
        ],
        "Jewelry & Watches|💍": [
            "Gold & Silver", "Fashion Jewelry", "Watches",
        ],
        "Free Stuff|🆓": [],
        "Other|📦": [],
    }

    added = []

    for parent_key, children in grouped.items():
        parts = parent_key.split("|")
        parent_name = parts[0]
        emoji = parts[1] if len(parts) > 1 else None

        # Create or update parent
        parent = db.query(models.Category).filter(models.Category.name == parent_name).first()
        if not parent:
            parent = models.Category(name=parent_name, active=True, parent_id=None, emoji=emoji)
            db.add(parent)
            db.commit()
            db.refresh(parent)
            added.append(parent_name)
        else:
            if emoji and parent.emoji != emoji:
                parent.emoji = emoji
            if parent.parent_id is not None:
                parent.parent_id = None
            db.commit()

        # Create or update children
        for child_name in children:
            child = db.query(models.Category).filter(models.Category.name == child_name).first()
            if not child:
                child = models.Category(name=child_name, active=True, parent_id=parent.id)
                db.add(child)
                added.append(f"  {parent_name} > {child_name}")
            else:
                if child.parent_id != parent.id:
                    child.parent_id = parent.id
            db.commit()

    # Deactivate categories not in the new list
    all_names = set()
    for parent_key, children in grouped.items():
        all_names.add(parent_key.split("|")[0])
        all_names.update(children)

    deactivated = []
    for cat in db.query(models.Category).all():
        if cat.name not in all_names:
            if cat.active:
                cat.active = False
                deactivated.append(cat.name)
        else:
            if not cat.active:
                cat.active = True
    db.commit()

    db.close()
    return {"message": "Seeding complete", "added": added, "deactivated": deactivated}

@app.get("/migrate_categories")
def migrate_categories():
    from sqlalchemy import text
    from .database import engine
    results = []
    for col, sql in [
        ("parent_id", "ALTER TABLE categories ADD COLUMN parent_id INTEGER REFERENCES categories(id)"),
        ("emoji", "ALTER TABLE categories ADD COLUMN emoji VARCHAR"),
    ]:
        try:
            with engine.connect() as conn:
                conn.execute(text(sql))
                conn.commit()
                results.append(f"Added {col}")
        except Exception as e:
            results.append(f"{col}: already exists or error")
    return {"message": "Migration complete", "results": results}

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

@app.get("/migrate_bigint")
def migrate_bigint():
    from sqlalchemy import text
    from .database import engine
    with engine.connect() as conn:
        try:
            conn.execute(text("ALTER TABLE users ALTER COLUMN telegram_id TYPE BIGINT"))
            conn.commit()
            return {"message": "Migration successful: telegram_id changed to BIGINT"}
        except Exception as e:
            return {"message": f"Migration failed: {e}"}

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

@app.get("/migrate_favorites")
def migrate_favorites():
    from .database import engine, Base
    from . import models
    try:
        # This will create the table if it doesn't exist
        models.Favorite.__table__.create(bind=engine)
        return {"message": "Migration successful: Created favorites table"}
    except Exception as e:
        return {"message": f"Migration failed: {e}"}

@app.get("/migrate_analytics")
def migrate_analytics():
    from .database import engine
    from . import models
    try:
        models.PostView.__table__.create(bind=engine, checkfirst=True)
        models.Setting.__table__.create(bind=engine, checkfirst=True)
        return {"message": "Migration successful: Created post_views and settings tables"}
    except Exception as e:
        return {"message": f"Migration failed: {e}"}

@app.get("/migrate_comments")
def migrate_comments():
    from .database import engine
    from . import models
    try:
        models.Comment.__table__.create(bind=engine, checkfirst=True)
        return {"message": "Migration successful: Created comments table"}
    except Exception as e:
        return {"message": f"Migration failed: {e}"}

@app.get("/migrate_payment_exempt")
def migrate_payment_exempt():
    from sqlalchemy import text
    from .database import engine
    with engine.connect() as conn:
        try:
            conn.execute(text("ALTER TABLE users ADD COLUMN payment_exempt BOOLEAN DEFAULT FALSE"))
            conn.commit()
            return {"message": "Migration successful: Added payment_exempt column"}
        except Exception as e:
            return {"message": f"Migration failed (maybe column exists): {e}"}

@app.get("/migrate_condition")
def migrate_condition():
    from sqlalchemy import text
    from .database import engine
    with engine.connect() as conn:
        try:
            conn.execute(text("ALTER TABLE posts ADD COLUMN condition VARCHAR"))
            conn.commit()
            return {"message": "Migration successful: Added condition column"}
        except Exception as e:
            return {"message": f"Migration failed (maybe column exists): {e}"}

@app.get("/migrate_negotiable")
def migrate_negotiable():
    from sqlalchemy import text
    from .database import engine
    with engine.connect() as conn:
        try:
            conn.execute(text("ALTER TABLE posts ADD COLUMN is_negotiable BOOLEAN DEFAULT FALSE"))
            conn.commit()
            return {"message": "Migration successful: Added is_negotiable column"}
        except Exception as e:
            return {"message": f"Migration failed (maybe column exists): {e}"}

@app.get("/migrate_comment_notifications")
def migrate_comment_notifications():
    from sqlalchemy import text
    from .database import engine
    with engine.connect() as conn:
        results = []
        for col in ["notification_message_id INTEGER", "notification_chat_id BIGINT"]:
            try:
                conn.execute(text(f"ALTER TABLE comments ADD COLUMN {col}"))
                conn.commit()
                results.append(f"Added {col.split()[0]}")
            except Exception as e:
                results.append(f"{col.split()[0]} already exists or failed: {e}")
        return {"message": results}

@app.get("/seed_settings")
def seed_settings():
    from .database import SessionLocal
    from . import models
    db = SessionLocal()
    defaults = {
        "analytics_enabled": "true",
        "notifications_enabled": "true",
        "payment_required": "true",
        "approval_required": "true",
    }
    added = []
    for key, value in defaults.items():
        exists = db.query(models.Setting).filter(models.Setting.key == key).first()
        if not exists:
            db.add(models.Setting(key=key, value=value))
            added.append(key)
    db.commit()
    db.close()
    return {"message": "Settings seeded", "added": added}

@app.get("/debug_schema")
def debug_schema():
    from sqlalchemy import inspect
    from .database import engine
    
    try:
        inspector = inspect(engine)
        columns = [c['name'] for c in inspector.get_columns('posts')]
        
        return {
            "table": "posts",
            "columns": columns,
            "has_seller_name": "seller_name" in columns,
            "dialect": engine.dialect.name
        }
    except Exception as e:
        return {"error": str(e)}

@app.get("/debug_settings")
def debug_settings():
    from .database import SessionLocal
    from . import models
    db = SessionLocal()
    settings = db.query(models.Setting).all()
    result = {s.key: s.value for s in settings}
    db.close()
    return result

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
