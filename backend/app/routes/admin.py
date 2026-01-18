from fastapi import APIRouter, Depends, HTTPException, Header
from sqlalchemy.orm import Session
from typing import List, Annotated, Optional
from .. import crud, schemas, database, auth, config

router = APIRouter(prefix="/admin", tags=["admin"])

def verify_admin(
    init_data: Optional[str] = Header(None, alias="X-Telegram-Init-Data"),
    bot_secret: Optional[str] = Header(None, alias="X-Bot-Secret"),
    db: Session = Depends(database.get_db)
):
    from ..config import settings
    # 1. Allow Bot Secret
    if bot_secret and bot_secret == settings.BOT_SECRET:
        return {"id": 0, "role": "admin", "username": "SuperBot"}

    if not init_data:
        raise HTTPException(status_code=401, detail="Missing authentication")

    user_data = auth.validate_init_data(init_data)
    telegram_id = user_data["id"]
    
    # Check config whitelist
    if telegram_id not in config.get_admin_ids():
         # Also check DB role
        user = crud.get_user_by_telegram_id(db, telegram_id)
        if not user or user.role != "admin":
            raise HTTPException(status_code=403, detail="Not an admin")
    return user_data

@router.get("/posts/pending", response_model=List[schemas.Post])
def get_pending_posts(
    user_data: dict = Depends(verify_admin),
    db: Session = Depends(database.get_db)
):
    return crud.get_posts(db, status="PENDING")

@router.post("/posts/{post_id}/approve")
async def approve_post(
    post_id: int,
    user_data: dict = Depends(verify_admin),
    db: Session = Depends(database.get_db)
):
    # 1. Update Status
    updated_post = crud.update_post_status(db, post_id, "APPROVED")

    from ..config import settings
    import httpx
    import json
    import os

    # 2. Broadcast to Channel (Async)
    try:
        channel_id = settings.CHANNEL_ID
        if not channel_id:
            print("Warning: No CHANNEL_ID set, skipping channel broadcast.")
        else:
            # Construct Caption
            web_app_url = settings.FRONTEND_URL
            # Fallback if not set
            if not web_app_url or "localhost" in web_app_url:
                 web_app_url = "https://t.me/EthioMartBot/app" # Generic fallback or need real one

            caption = (
                f"✨ <b>New Arrival!</b>\n\n"
                f"📦 <b>{updated_post.title}</b>\n"
                f"💰 {updated_post.price} ETB\n"
                f"📂 {updated_post.category.name}\n\n"
                f"<i>{updated_post.description[:100]}...</i>\n\n"
                f"📞 Contact: {updated_post.phone}\n"
            )

            # Button to Web App (Direct Link)
            # Using Direct Mini App Link format if possible, otherwise web link
            # Format: https://t.me/botusername/appname?startapp=command
            # We don't know bot username easily here without config.
            # We'll use the HTTPS URL.
            kb = {
                "inline_keyboard": [[
                    {"text": "🛍️ Buy Now", "url": f"{web_app_url}/product/{post_id}"}
                ]]
            }

            api_base = f"https://api.telegram.org/bot{settings.BOT_TOKEN}"
            first_img = updated_post.images[0] if updated_post.images else None

            async with httpx.AsyncClient() as client:
                payload = {
                    "chat_id": channel_id,
                    "caption": caption,
                    "parse_mode": "HTML",
                    "reply_markup": json.dumps(kb)
                }

                files = None
                if first_img:
                    if first_img.startswith("/"):
                         # Local File
                         local_path = first_img.lstrip("/")
                         if os.path.exists(local_path):
                             files = {"photo": open(local_path, "rb")}
                             await client.post(f"{api_base}/sendPhoto", data=payload, files=files)
                         else:
                             payload["text"] = caption + "\n\n(Image missing)"
                             del payload["caption"]
                             await client.post(f"{api_base}/sendMessage", json=payload)
                    else:
                        # Generic URL or ID
                        payload["photo"] = first_img
                        await client.post(f"{api_base}/sendPhoto", json=payload)
                else:
                    payload["text"] = caption
                    del payload["caption"]
                    await client.post(f"{api_base}/sendMessage", json=payload)

    except Exception as e:
        print(f"Channel Broadcast Failed: {e}")

    # 3. Notify all bot users about the new listing
    try:
        all_users = crud.get_all_active_users(db)
        api_base = f"https://api.telegram.org/bot{settings.BOT_TOKEN}"

        # Shorter notification for individual users
        user_caption = (
            f"🆕 <b>New Listing Available!</b>\n\n"
            f"📦 <b>{updated_post.title}</b>\n"
            f"💰 {updated_post.price} ETB\n"
            f"📂 Category: {updated_post.category.name}\n\n"
            f"Tap below to view details!"
        )

        web_app_url = settings.FRONTEND_URL
        if not web_app_url or "localhost" in web_app_url:
            web_app_url = "https://t.me/EthioMartBot/app"

        kb = {
            "inline_keyboard": [[
                {"text": "👀 View Listing", "url": f"{web_app_url}/product/{post_id}"}
            ]]
        }

        first_img = updated_post.images[0] if updated_post.images else None

        async with httpx.AsyncClient(timeout=30.0) as client:
            success_count = 0
            fail_count = 0

            for user in all_users:
                try:
                    payload = {
                        "chat_id": user.telegram_id,
                        "caption": user_caption,
                        "parse_mode": "HTML",
                        "reply_markup": json.dumps(kb)
                    }

                    if first_img:
                        # Use file_id or URL (not local path for user notifications)
                        if not first_img.startswith("/"):
                            payload["photo"] = first_img
                            await client.post(f"{api_base}/sendPhoto", json=payload)
                        else:
                            # Skip local files for user notifications
                            payload["text"] = user_caption
                            del payload["caption"]
                            await client.post(f"{api_base}/sendMessage", json=payload)
                    else:
                        payload["text"] = user_caption
                        del payload["caption"]
                        await client.post(f"{api_base}/sendMessage", json=payload)

                    success_count += 1

                except Exception as user_error:
                    fail_count += 1
                    # User might have blocked the bot
                    if "bot was blocked by the user" in str(user_error).lower():
                        # Mark user as blocked
                        user.is_blocked = True
                        db.commit()
                    print(f"Failed to notify user {user.telegram_id}: {user_error}")

            print(f"User notification complete: {success_count} successful, {fail_count} failed")

    except Exception as e:
        print(f"User Broadcast Failed: {e}")

    return updated_post

@router.post("/posts/{post_id}/reject")
def reject_post(
    post_id: int,
    reason: str = "AdminRejected",
    user_data: dict = Depends(verify_admin),
    db: Session = Depends(database.get_db)
):
    return crud.update_post_status(db, post_id, "REJECTED", reason=reason)

@router.post("/categories", response_model=schemas.Category)
def create_category(
    category: schemas.CategoryCreate,
    user_data: dict = Depends(verify_admin),
    db: Session = Depends(database.get_db)
):
    return crud.create_category(db, category)
