from fastapi import APIRouter, Depends, HTTPException, Header, BackgroundTasks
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
    background_tasks: BackgroundTasks,
    user_data: dict = Depends(verify_admin),
    db: Session = Depends(database.get_db)
):
    # 1. Update Status
    updated_post = crud.update_post_status(db, post_id, "APPROVED")
    if not updated_post:
        raise HTTPException(status_code=404, detail="Post not found")

    # Capture post data before returning (ORM object won't be available in background)
    post_data = {
        "id": updated_post.id,
        "title": updated_post.title,
        "price": updated_post.price,
        "description": (updated_post.description or "")[:100],
        "phone": updated_post.phone,
        "category_name": updated_post.category.name if updated_post.category else "Unknown",
        "images": updated_post.images or [],
    }

    # 2. Schedule notifications in background (don't block the response)
    background_tasks.add_task(_send_approve_notifications, post_id, post_data)

    return {"id": updated_post.id, "status": "APPROVED"}


async def _send_approve_notifications(post_id: int, post_data: dict):
    """Background task: broadcast to channel + notify users."""
    from ..config import settings, get_admin_ids
    from ..database import SessionLocal
    import httpx
    import json
    import time

    api_base = f"https://api.telegram.org/bot{settings.BOT_TOKEN}"
    web_app_url = settings.FRONTEND_URL
    if not web_app_url or "localhost" in web_app_url:
        web_app_url = "https://marketplace-three-umber.vercel.app"

    images = post_data["images"]
    valid_images = [img for img in images if img and not img.startswith("/")]

    async with httpx.AsyncClient(timeout=30.0) as client:
        # --- Channel Broadcast ---
        try:
            channel_id = settings.CHANNEL_ID
            if channel_id:
                # Get seller info from database to check username
                try:
                    from .. import models
                    notify_db = SessionLocal()
                    post_obj = notify_db.query(models.Post).filter(models.Post.id == post_id).first()
                    seller_username = post_obj.contact_info if post_obj else None
                    notify_db.close()
                except Exception:
                    seller_username = None

                # Build contact line
                contact_line = ""
                if seller_username:
                    contact_line = f"💬 Telegram: @{seller_username}\n"
                else:
                    contact_line = f"💬 Contact via SMS\n"
                contact_line += f"📞 Phone: {post_data['phone']}\n"

                caption = (
                    f"✨ <b>New Arrival!</b>\n\n"
                    f"📦 <b>{post_data['title']}</b>\n"
                    f"💰 {post_data['price']} ETB\n"
                    f"📂 {post_data['category_name']}\n\n"
                    f"<i>{post_data['description']}...</i>\n\n"
                    f"{contact_line}"
                )
                from urllib.parse import quote
                from ..config import get_bot_username
                bot_username = get_bot_username()
                if bot_username:
                    share_link = f"https://t.me/{bot_username}?startapp=product_{post_id}"
                else:
                    share_link = f"{web_app_url}/product/{post_id}"
                ch_share_text = f"Check out: {post_data['title']} - {post_data['price']} ETB"
                ch_share_url = f"https://t.me/share/url?url={quote(share_link)}&text={quote(ch_share_text)}"

                kb = json.dumps({"inline_keyboard": [
                    [{"text": "🛍️ Buy Now", "web_app": {"url": f"{web_app_url}/product/{post_id}"}}],
                    [{"text": "📤 Share", "url": ch_share_url}]
                ]})

                if valid_images:
                    # Send all images as media group (album) for full screen viewing
                    media = []
                    for idx, img_url in enumerate(valid_images[:10]):  # Max 10 images
                        media_item = {
                            "type": "photo",
                            "media": img_url
                        }
                        if idx == 0:
                            # First image gets the caption
                            media_item["caption"] = caption
                            media_item["parse_mode"] = "HTML"
                        media.append(media_item)

                    # Send media group
                    await client.post(f"{api_base}/sendMediaGroup", json={
                        "chat_id": channel_id,
                        "media": media
                    })

                    # Send Buy button in separate message
                    await client.post(f"{api_base}/sendMessage", json={
                        "chat_id": channel_id,
                        "text": f"⬆️ <b>{post_data['title']}</b> - {post_data['price']} ETB",
                        "parse_mode": "HTML",
                        "reply_markup": kb
                    })
                else:
                    # No images, send text only
                    await client.post(f"{api_base}/sendMessage", json={
                        "chat_id": channel_id,
                        "text": caption,
                        "parse_mode": "HTML",
                        "reply_markup": kb
                    })
        except Exception as e:
            print(f"Channel Broadcast Failed: {e}")

        # --- User Notifications ---
        try:
            from .. import models
            notify_db = SessionLocal()
            all_users = notify_db.query(models.User).filter(models.User.is_blocked == False).all()
            notify_db.close()
        except Exception as e:
            print(f"Failed to get users for notification: {e}")
            return

        timestamp = int(time.time())

        # Get seller username for contact info
        try:
            from .. import models
            notify_db = SessionLocal()
            post_obj = notify_db.query(models.Post).filter(models.Post.id == post_id).first()
            seller_username = post_obj.contact_info if post_obj else None
            notify_db.close()
        except Exception:
            seller_username = None

        # Build contact hint
        contact_hint = ""
        if seller_username:
            contact_hint = f"\n💬 Chat with @{seller_username}"
        else:
            contact_hint = f"\n💬 Contact via SMS: {post_data['phone']}"

        user_caption = (
            f"🆕 <b>New Listing Available!</b>\n\n"
            f"📦 <b>{post_data['title']}</b>\n"
            f"💰 {post_data['price']} ETB\n"
            f"📂 Category: {post_data['category_name']}"
            f"{contact_hint}\n\n"
            f"Tap below to view details!"
        )
        from urllib.parse import quote
        from ..config import get_bot_username
        bot_username = get_bot_username()
        if bot_username:
            user_share_link = f"https://t.me/{bot_username}?startapp=product_{post_id}"
        else:
            user_share_link = f"{web_app_url}/product/{post_id}"
        share_text = f"Check out this listing: {post_data['title']} - {post_data['price']} ETB"
        share_url = f"https://t.me/share/url?url={quote(user_share_link)}&text={quote(share_text)}"

        kb = json.dumps({"inline_keyboard": [
            [{"text": "👀 View Listing", "web_app": {"url": f"{web_app_url}/product/{post_id}?t={timestamp}"}}],
            [
                {"text": "🤍 Add to Favorites", "callback_data": f"fav_{post_id}"},
                {"text": "📤 Share", "url": share_url}
            ]
        ]})

        success_count = 0
        fail_count = 0

        for user in all_users:
            try:
                if valid_images:
                    # Send all images as media group (album) for full screen viewing
                    media = []
                    for idx, img_url in enumerate(valid_images[:10]):  # Max 10 images
                        media_item = {
                            "type": "photo",
                            "media": img_url
                        }
                        if idx == 0:
                            # First image gets the caption
                            media_item["caption"] = user_caption
                            media_item["parse_mode"] = "HTML"
                        media.append(media_item)

                    # Send media group
                    await client.post(f"{api_base}/sendMediaGroup", json={
                        "chat_id": user.telegram_id,
                        "media": media
                    })

                    # Send action buttons in separate message
                    await client.post(f"{api_base}/sendMessage", json={
                        "chat_id": user.telegram_id,
                        "text": f"⬆️ <b>{post_data['title']}</b> - {post_data['price']} ETB",
                        "parse_mode": "HTML",
                        "reply_markup": kb
                    })
                else:
                    # No images, send text only
                    await client.post(f"{api_base}/sendMessage", json={
                        "chat_id": user.telegram_id,
                        "text": user_caption,
                        "parse_mode": "HTML",
                        "reply_markup": kb
                    })

                success_count += 1
            except Exception as user_error:
                fail_count += 1
                print(f"Failed to notify user {user.telegram_id}: {user_error}")

        print(f"User notification complete: {success_count} successful, {fail_count} failed")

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

# Analytics
@router.get("/analytics")
def get_analytics(
    user_data: dict = Depends(verify_admin),
    db: Session = Depends(database.get_db)
):
    try:
        return crud.get_analytics_summary(db)
    except Exception:
        db.rollback()
        return {
            "total_users": 0, "total_posts": 0, "total_views": 0,
            "pending_posts": 0, "approved_posts": 0, "blocked_users": 0,
            "active_sellers": 0, "recent_users": [], "top_viewed_posts": []
        }

# User Management
@router.get("/users")
def get_users(
    search: Optional[str] = None,
    skip: int = 0,
    limit: int = 50,
    user_data: dict = Depends(verify_admin),
    db: Session = Depends(database.get_db)
):
    users = crud.get_all_users(db, search=search, skip=skip, limit=limit)
    return [
        {
            "id": u.id,
            "telegram_id": u.telegram_id,
            "username": u.username,
            "role": u.role,
            "is_blocked": u.is_blocked,
            "payment_exempt": getattr(u, "payment_exempt", False),
            "created_at": u.created_at.isoformat() if u.created_at else None,
            "post_count": getattr(u, "post_count", 0)
        }
        for u in users
    ]

@router.post("/users/{user_id}/block")
def toggle_block_user(
    user_id: int,
    user_data: dict = Depends(verify_admin),
    db: Session = Depends(database.get_db)
):
    user = crud.toggle_user_block(db, user_id)
    if not user:
        raise HTTPException(status_code=404, detail="User not found")
    return {"id": user.id, "is_blocked": user.is_blocked}

@router.post("/users/{user_id}/role")
def change_user_role(
    user_id: int,
    role: str,
    user_data: dict = Depends(verify_admin),
    db: Session = Depends(database.get_db)
):
    if role not in ("user", "seller", "admin"):
        raise HTTPException(status_code=400, detail="Invalid role. Use: user, seller, admin")
    user = crud.update_user_role(db, user_id, role)
    if not user:
        raise HTTPException(status_code=404, detail="User not found")
    return {"id": user.id, "role": user.role}

# Settings
@router.get("/settings")
def get_settings(
    user_data: dict = Depends(verify_admin),
    db: Session = Depends(database.get_db)
):
    settings = crud.get_all_settings(db)
    return {s.key: s.value for s in settings}

@router.put("/settings")
def update_settings(
    setting: schemas.SettingUpdate,
    user_data: dict = Depends(verify_admin),
    db: Session = Depends(database.get_db)
):
    updated = crud.update_setting(db, setting.key, setting.value)
    return {"key": updated.key, "value": updated.value}

# Payment Exempt Toggle
@router.post("/users/{user_id}/payment-exempt")
def toggle_payment_exempt(
    user_id: int,
    user_data: dict = Depends(verify_admin),
    db: Session = Depends(database.get_db)
):
    user = crud.toggle_payment_exempt(db, user_id)
    if not user:
        raise HTTPException(status_code=404, detail="User not found")
    return {"id": user.id, "payment_exempt": user.payment_exempt}

# Broadcast
@router.post("/broadcast")
async def broadcast_message(
    body: schemas.BroadcastMessage,
    background_tasks: BackgroundTasks,
    user_data: dict = Depends(verify_admin),
    db: Session = Depends(database.get_db)
):
    users = crud.get_all_active_users(db)
    telegram_ids = [u.telegram_id for u in users]
    background_tasks.add_task(_send_broadcast, body.message, telegram_ids)
    return {"message": "Broadcast queued", "recipients": len(telegram_ids)}


async def _send_broadcast(message: str, telegram_ids: list):
    """Background task: send a message to all active users."""
    from ..config import settings
    import httpx

    api_base = f"https://api.telegram.org/bot{settings.BOT_TOKEN}"
    success = 0
    failed = 0

    async with httpx.AsyncClient(timeout=30.0) as client:
        for tid in telegram_ids:
            try:
                await client.post(
                    f"{api_base}/sendMessage",
                    json={"chat_id": tid, "text": message, "parse_mode": "HTML"}
                )
                success += 1
            except Exception as e:
                failed += 1
                print(f"Broadcast failed for {tid}: {e}")

    print(f"Broadcast complete: {success} sent, {failed} failed")

# Admin Delete Post
@router.delete("/posts/{post_id}")
def admin_delete_post(
    post_id: int,
    user_data: dict = Depends(verify_admin),
    db: Session = Depends(database.get_db)
):
    post = crud.get_post(db, post_id)
    if not post:
        raise HTTPException(status_code=404, detail="Post not found")
    crud.delete_post(db, post_id)
    return {"message": "Post deleted"}

# Admin Listings (all posts, any status)
@router.get("/listings")
def get_all_listings(
    search: Optional[str] = None,
    status: Optional[str] = "ALL",
    skip: int = 0,
    limit: int = 50,
    user_data: dict = Depends(verify_admin),
    db: Session = Depends(database.get_db)
):
    posts = crud.get_posts(db, search=search, status=status, skip=skip, limit=limit)
    return [
        {
            "id": p.id,
            "title": p.title,
            "price": p.price,
            "status": p.status,
            "seller_name": p.seller_name,
            "contact_info": p.contact_info,
            "images": p.images,
            "created_at": p.created_at.isoformat() if p.created_at else None,
            "category": p.category.name if p.category else None,
            "seller_username": p.seller.username if p.seller else None,
        }
        for p in posts
    ]
