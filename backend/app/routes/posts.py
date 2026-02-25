from fastapi import APIRouter, Depends, HTTPException, Header
from sqlalchemy.orm import Session
from typing import List, Optional, Annotated
from .. import crud, schemas, database, auth

router = APIRouter(prefix="/posts", tags=["posts"])






@router.get("/debug_notify")
async def debug_notify():
    """
    DEBUG ENDPOINT: Test Admin Notifications
    """
    import httpx
    import os
    from ..config import settings, get_admin_ids
    
    results = {
        "env_bot_token": "FOUND" if settings.BOT_TOKEN else "MISSING",
        "env_admin_ids_raw": settings.ADMIN_IDS,
        "parsed_admin_ids": [],
        "attempts": []
    }
    
    try:
        admin_ids = get_admin_ids()
        results["parsed_admin_ids"] = admin_ids
    except Exception as e:
        results["error_parsing_ids"] = str(e)
        return results

    if not admin_ids:
        results["error"] = "No Admin IDs parsed"
        return results
        
    api_base = f"https://api.telegram.org/bot{settings.BOT_TOKEN}"
    
    async with httpx.AsyncClient() as client:
        for admin_id in admin_ids:
            attempt = {"id": admin_id, "status": "pending"}
            try:
                payload = {
                    "chat_id": admin_id,
                    "text": "🔍 DEBUG: This is a test notification from your Marketplace Backend."
                }
                resp = await client.post(f"{api_base}/sendMessage", json=payload)
                attempt["http_status"] = resp.status_code
                attempt["response"] = resp.text
                if resp.status_code == 200:
                    attempt["status"] = "success"
                else:
                    attempt["status"] = "failed"
            except Exception as e:
                attempt["status"] = "error"
                attempt["error"] = str(e)
                
            results["attempts"].append(attempt)
            
    return results

@router.get("/categories", response_model=List[schemas.Category])
def get_categories(db: Session = Depends(database.get_db)):
    return crud.get_categories(db)

@router.get("/categories/grouped")
def get_categories_grouped(db: Session = Depends(database.get_db)):
    """Return categories grouped by parent for the frontend."""
    from .. import models
    all_cats = db.query(models.Category).filter(models.Category.active == True).order_by(models.Category.id).all()

    # Build parent groups
    parents = [c for c in all_cats if c.parent_id is None]
    children_map = {}
    for c in all_cats:
        if c.parent_id is not None:
            children_map.setdefault(c.parent_id, []).append(c)

    result = []
    other = None
    for p in parents:
        kids = children_map.get(p.id, [])
        entry = {
            "id": p.id,
            "name": p.name,
            "emoji": p.emoji,
            "children": [{"id": k.id, "name": k.name} for k in kids],
        }
        if p.name == "Other":
            other = entry
        else:
            result.append(entry)
    if other:
        result.append(other)
    return result


@router.get("/", response_model=List[schemas.Post])
def get_posts(
    category_id: Optional[int] = None,
    seller_id: Optional[int] = None,
    search: Optional[str] = None,
    min_price: Optional[float] = None,
    max_price: Optional[float] = None,
    date_from: Optional[str] = None,
    date_to: Optional[str] = None,
    skip: int = 0,
    limit: int = 20,
    init_data: Optional[str] = Header(None, alias="X-Telegram-Init-Data"),
    db: Session = Depends(database.get_db)
):
    """
    Get generic approved posts for the marketplace.
    """
    posts = crud.get_posts(
        db,
        category_id=category_id,
        seller_id=seller_id,
        search=search,
        min_price=min_price,
        max_price=max_price,
        date_from=date_from,
        date_to=date_to,
        status="APPROVED",
        skip=skip,
        limit=limit
    )
    
    # Enrich posts with comment stats
    for p in posts:
        try:
            stats = crud.get_comment_stats(db, p.id)
            setattr(p, "comment_count", stats["comment_count"])
            setattr(p, "average_rating", stats["average_rating"])
        except Exception:
            pass

    # Check Favorites
    if init_data:
        try:
            user_data = auth.validate_init_data(init_data)
            user = crud.get_user_by_telegram_id(db, user_data["id"])
            if user:
                user_favs = crud.get_favorites(db, user.id)
                fav_ids = {fav.id for fav in user_favs}

                for p in posts:
                    if p.id in fav_ids:
                        setattr(p, "is_favorited", True)
        except Exception:
            pass

    return posts

@router.get("/favorites", response_model=List[schemas.Post])
def get_my_favorites(
    init_data: str = Header(..., alias="X-Telegram-Init-Data"),
    db: Session = Depends(database.get_db)
):
    try:
        user_data = auth.validate_init_data(init_data)
        user = crud.get_user_by_telegram_id(db, user_data["id"])
        if not user:
            return []
        
        posts = crud.get_favorites(db, user.id)
        # Ensure is_favorited is set to True
        for p in posts:
            setattr(p, "is_favorited", True)
            
        return posts
    except Exception as e:
        raise HTTPException(status_code=401, detail=str(e))

@router.get("/{post_id}", response_model=schemas.Post)
def get_post(
    post_id: int,
    init_data: Optional[str] = Header(None, alias="X-Telegram-Init-Data"),
    db: Session = Depends(database.get_db)
):
    post = crud.get_post(db, post_id)
    if not post:
        raise HTTPException(status_code=404, detail="Post not found")

    is_favorited = False
    user_id = None

    # Check Favorite
    if init_data:
        try:
            user_data = auth.validate_init_data(init_data)
            user = crud.get_user_by_telegram_id(db, user_data["id"])
            if user:
                user_id = user.id
                user_favs = crud.get_favorites(db, user.id)
                fav_ids = {fav.id for fav in user_favs}
                if post.id in fav_ids:
                    is_favorited = True
        except Exception:
            try:
                db.rollback()
            except Exception:
                pass

    # Track view if analytics enabled
    view_count = 0
    try:
        analytics_enabled = crud.get_setting(db, "analytics_enabled", "true")
        if analytics_enabled == "true":
            crud.record_post_view(db, post_id, user_id)
        view_count = crud.get_post_view_count(db, post_id)
    except Exception:
        try:
            db.rollback()
        except Exception:
            pass

    # Re-fetch post to ensure clean ORM state after any rollbacks
    post = crud.get_post(db, post_id)
    if not post:
        raise HTTPException(status_code=404, detail="Post not found")

    # Comment stats
    comment_count = 0
    average_rating = 0.0
    try:
        stats = crud.get_comment_stats(db, post_id)
        comment_count = stats["comment_count"]
        average_rating = stats["average_rating"]
    except Exception:
        try:
            db.rollback()
        except Exception:
            pass

    setattr(post, "is_favorited", is_favorited)
    setattr(post, "view_count", view_count)
    setattr(post, "comment_count", comment_count)
    setattr(post, "average_rating", average_rating)

    return post

@router.post("/", response_model=schemas.Post)
async def create_post(
    post: schemas.PostCreate,
    init_data: Optional[str] = Header(None, alias="X-Telegram-Init-Data"),
    bot_secret: Optional[str] = Header(None, alias="X-Bot-Secret"),
    db: Session = Depends(database.get_db)
):
    """
    Create a new post.
    """
    from ..config import settings
    seller_id = None
    
    # 1. Check if Bot
    if bot_secret and bot_secret == settings.BOT_SECRET:
         # In this case, we need to find or create the user based on the context passed? 
         # But the schema doesn't have user_id. The Bot should pass it.
         # Actually, the Bot conversation has the user info.
         # We'll need to modify the endpoint to accept a seller_id or create one on the fly.
         # But `post` schema is PostCreate.
         # Let's trust the Caller to handle user creation first.
         # But wait, we need the `seller_id` for the foreign key.
         # Let's assume the Bot calls /users/auth first or we look up by telegram_id if we pass it.
         # Easier: The Bot calls a new endpoint /posts/bot_create which accepts telegram_id.
         pass
    elif init_data:
        try:
            user_data = auth.validate_init_data(init_data)
            user = crud.get_user_by_telegram_id(db, user_data["id"])
            if not user:
                # Auto-Register User on the fly
                # This happens if they didn't start the bot but opened the web app directly
                user_in = schemas.UserCreate(
                    telegram_id=user_data["id"],
                    username=user_data.get("username"),
                    role="user"
                )
                user = crud.create_user(db, user_in)
                print(f"DEBUG: Auto-registered user {user.telegram_id} during post creation")
            seller_id = user.id
        except HTTPException:
            raise
        except Exception as e:
            raise HTTPException(status_code=401, detail=f"Authentication failed: {str(e)}")
    else:
        # ALLOW DEBUGGING: If no init_data, checking if we can find a default user or just create one?
        # Better: just set seller_id to 1 (if it exists) or fail with less severity for testing?
        # No, allowing unauthenticated posts is bad.
        # BUT user is stuck.
        # Let's return a specific error explaining "Please open in Telegram".
        raise HTTPException(status_code=401, detail="Authentication required. Please open this Mini App inside Telegram.")
        
    db_post = crud.create_post(db, post, seller_id=seller_id)

    # Check if approval is required
    approval_required = crud.get_setting(db, "approval_required", "true")
    if approval_required == "false":
        # Auto-approve the post
        crud.update_post_status(db, db_post.id, "APPROVED")
        db.refresh(db_post)

        # Trigger broadcast notifications immediately (no admin approval needed)
        from ..routes.admin import _send_approve_notifications
        post_data = {
            "id": db_post.id,
            "title": db_post.title,
            "price": db_post.price,
            "description": (db_post.description or "")[:100],
            "phone": db_post.phone,
            "category_name": db_post.category.name if db_post.category else "Unknown",
            "images": db_post.images or [],
        }

        import asyncio
        asyncio.create_task(_send_approve_notifications(db_post.id, post_data))

        return db_post

    # Notify Admins for Approval (only if approval is required)
    try:
        import httpx
        import json
        import os
        from ..config import settings, get_admin_ids
        
        # Build message
        caption = (
           f"🆕 <b>New Listing Pending Approval</b>\n\n"
           f"<b>Title:</b> {db_post.title}\n"
           f"<b>Price:</b> {db_post.price} ETB\n"
           f"<b>Category:</b> {db_post.category.name}\n"
           f"<b>Seller:</b> @{db_post.seller.username or 'Unknown'}\n"
           f"<b>Phone:</b> {db_post.phone}\n"
           f"<b>Source:</b> Web App"
        )
        
        kb = {
            "inline_keyboard": [
                [
                    {"text": "✅ Approve", "callback_data": f"approve_{db_post.id}"},
                    {"text": "❌ Reject", "callback_data": f"reject_{db_post.id}"}
                ]
            ]
        }
        
        admin_ids = get_admin_ids()
        
        if not admin_ids:
            print("ERROR: No ADMIN_IDS found. Cannot send notification.")
            return db_post

        api_base = f"https://api.telegram.org/bot{settings.BOT_TOKEN}"

        # Handle Images
        first_img = db_post.images[0] if db_post.images else None
        payment_proof = db_post.payment_screenshot

        async with httpx.AsyncClient() as client:
            for admin_id in admin_ids:
                try:
                    # 1. Product Notification
                    payload = {
                        "chat_id": admin_id,
                        "caption": caption,
                        "parse_mode": "HTML",
                        "reply_markup": json.dumps(kb)
                    }
                    
                    sent_success = False
                    
                    if first_img:
                        try:
                            if first_img.startswith("/"):
                                 # Local File
                                 # Construct absolute path to ensure we look in the right place
                                 # Assuming app/static/images is where they are
                                 current_dir = os.getcwd() # Should be backend/
                                 relative_path = first_img.lstrip("/") # static/images/uuid...
                                 local_path = os.path.join(current_dir, relative_path)
                                 
                                 print(f"DEBUG: Looking for image at {local_path}")
                                 
                                 if os.path.exists(local_path):
                                     files = {"photo": open(local_path, "rb")}
                                     # Note: data=payload for multipart/form-data
                                     await client.post(f"{api_base}/sendPhoto", data=payload, files=files)
                                     sent_success = True
                                 else:
                                     print(f"DEBUG: Image file NOT FOUND at {local_path}")
                                     # FALLBACK: Try Public URL
                                     # If settings.BACKEND_URL is set (e.g. https://myapp.onrender.com)
                                     # and relative_path is static/images/file.jpg
                                     # We constructs full URL.
                                     
                                     backend_url = settings.BACKEND_URL
                                     if "localhost" not in backend_url and backend_url:
                                          public_img_url = f"{backend_url}/{relative_path.replace(os.path.sep, '/')}"
                                          print(f"DEBUG: Trying Public URL Fallback: {public_img_url}")
                                          payload["photo"] = public_img_url
                                          await client.post(f"{api_base}/sendPhoto", json=payload)
                                          sent_success = True
                                     else:
                                          # File missing
                                          payload["text"] = caption + "\n\n(Image missing on server & No Public URL)"
                                          del payload["caption"]
                                          await client.post(f"{api_base}/sendMessage", json=payload)
                                          sent_success = True
                            else:
                                 # URL or File ID
                                 payload["photo"] = first_img
                                 await client.post(f"{api_base}/sendPhoto", json=payload)
                                 sent_success = True
                        except Exception as img_err:
                            print(f"Failed to send image to {admin_id}: {img_err}")
                            # Fallback will trigger below
                            sent_success = False

                    if not sent_success:
                        # Fallback to text
                        payload["text"] = caption
                        if "caption" in payload: del payload["caption"]
                        if "photo" in payload: del payload["photo"]
                        await client.post(f"{api_base}/sendMessage", json=payload)

                    # 2. Payment Proof (Follow-up)
                    if payment_proof:
                        proof_payload = {
                            "chat_id": admin_id,
                            "caption": "💰 <b>Payment Verification Screenshot</b>",
                            "parse_mode": "HTML"
                        }
                        
                        try:
                            if payment_proof.startswith("/"):
                                 local_path = payment_proof.lstrip("/")
                                 if os.path.exists(local_path):
                                     pf_files = {"photo": open(local_path, "rb")}
                                     await client.post(f"{api_base}/sendPhoto", data=proof_payload, files=pf_files)
                                 else:
                                     # FALLBACK: Try Public URL for Payment
                                     backend_url = settings.BACKEND_URL
                                     if "localhost" not in backend_url and backend_url:
                                         relative_path = payment_proof.lstrip("/")
                                         public_img_url = f"{backend_url}/{relative_path.replace(os.path.sep, '/')}"
                                         print(f"DEBUG: Payment Fallback URL: {public_img_url}")
                                         proof_payload["photo"] = public_img_url
                                         await client.post(f"{api_base}/sendPhoto", json=proof_payload)
                                     else:
                                         await client.post(f"{api_base}/sendMessage", json={"chat_id": admin_id, "text": "💰 Payment Proof missing on server"})
                            else:
                                 proof_payload["photo"] = payment_proof
                                 await client.post(f"{api_base}/sendPhoto", json=proof_payload)
                        except Exception as pay_err:
                             print(f"Failed to send payment proof: {pay_err}")
                             await client.post(f"{api_base}/sendMessage", json={"chat_id": admin_id, "text": "💰 Payment Proof Error (Check logs)"})

                except Exception as ex:
                    print(f"Failed to notify admin {admin_id}: {ex}")

    except Exception as e:
        print(f"Notification Logic Failed: {e}")
        # CRASH REPORTER: Try to tell the admin what happened
        try:
             import httpx
             from ..config import settings, get_admin_ids
             api_base = f"https://api.telegram.org/bot{settings.BOT_TOKEN}"
             # We assume get_admin_ids works since debug worked
             err_admins = get_admin_ids()
             if err_admins:
                 async with httpx.AsyncClient() as client:
                     for aid in err_admins:
                         await client.post(
                             f"{api_base}/sendMessage", 
                             json={"chat_id": aid, "text": f"⚠️ <b>Backend Notification Error:</b>\n{str(e)}", "parse_mode": "HTML"}
                         )
        except:
             pass

    return db_post

@router.post("/bot_create", response_model=schemas.Post)
def bot_create_post(
    post: schemas.PostCreate,
    telegram_id: int,
    username: Optional[str],
    bot_secret: str = Header(alias="X-Bot-Secret"),
    db: Session = Depends(database.get_db)
):
    from ..config import settings
    if bot_secret != settings.BOT_SECRET:
        raise HTTPException(status_code=403, detail="Invalid Bot Secret")
        
    user = crud.get_user_by_telegram_id(db, telegram_id)
    if not user:
        user_in = schemas.UserCreate(telegram_id=telegram_id, username=username, role="user")
        user = crud.create_user(db, user_in)
        
    db_post = crud.create_post(db, post, seller_id=user.id)

    # Check if approval is required
    approval_required = crud.get_setting(db, "approval_required", "true")
    if approval_required == "false":
        crud.update_post_status(db, db_post.id, "APPROVED")
        db.refresh(db_post)

    return db_post



@router.post("/{post_id}/favorite")
async def toggle_favorite(
    post_id: int,
    init_data: str = Header(..., alias="X-Telegram-Init-Data"),
    db: Session = Depends(database.get_db)
):
    try:
        user_data = auth.validate_init_data(init_data)
        user = crud.get_user_by_telegram_id(db, user_data["id"])
        if not user:
             user_in = schemas.UserCreate(telegram_id=user_data["id"], username=user_data.get("username"), role="user")
             user = crud.create_user(db, user_in)

        added = crud.toggle_favorite(db, user.id, post_id)

        # Notify seller when someone favorites their listing
        if added:
            try:
                from .. import models
                post = crud.get_post(db, post_id)
                if post:
                    seller = db.query(models.User).filter(models.User.id == post.seller_id).first()
                    if seller and seller.telegram_id and seller.telegram_id != user_data["id"]:
                        from ..config import settings as app_settings
                        import httpx, time

                        buyer_name = f"@{user.username}" if user.username else "Someone"
                        fav_count = db.query(models.Favorite).filter(models.Favorite.post_id == post_id).count()

                        notification_text = (
                            f"❤️ <b>{buyer_name} saved your listing!</b>\n\n"
                            f"<b>{post.title}</b>\n"
                            f"Total saves: {fav_count}"
                        )

                        web_app_url = app_settings.FRONTEND_URL
                        if not web_app_url or "localhost" in web_app_url:
                            web_app_url = "https://marketplace-three-umber.vercel.app"
                        timestamp = int(time.time())

                        api_base = f"https://api.telegram.org/bot{app_settings.BOT_TOKEN}"
                        async with httpx.AsyncClient(timeout=10.0) as client:
                            await client.post(f"{api_base}/sendMessage", json={
                                "chat_id": seller.telegram_id,
                                "text": notification_text,
                                "parse_mode": "HTML",
                                "reply_markup": {
                                    "inline_keyboard": [
                                        [{"text": "👀 View Listing", "web_app": {"url": f"{web_app_url}/product/{post_id}?t={timestamp}"}}]
                                    ]
                                }
                            })
            except Exception as notify_err:
                print(f"Failed to send favorite notification: {notify_err}")

        return {"favorited": added}
    except Exception as e:
        raise HTTPException(status_code=401, detail=str(e))

@router.post("/{post_id}/bot_favorite")
def bot_toggle_favorite(
    post_id: int,
    telegram_id: int,
    bot_secret: str = Header(alias="X-Bot-Secret"),
    db: Session = Depends(database.get_db)
):
    """Toggle favorite via bot (no init_data needed)."""
    from ..config import settings
    if bot_secret != settings.BOT_SECRET:
        raise HTTPException(status_code=403, detail="Invalid Bot Secret")

    user = crud.get_user_by_telegram_id(db, telegram_id)
    if not user:
        raise HTTPException(status_code=404, detail="User not found")

    added = crud.toggle_favorite(db, user.id, post_id)
    return {"favorited": added}

@router.put("/{post_id}", response_model=schemas.Post)
async def update_post(
    post_id: int,
    updates: schemas.PostUpdate,
    init_data: Optional[str] = Header(None, alias="X-Telegram-Init-Data"),
    db: Session = Depends(database.get_db)
):
    try:
        if not init_data:
             raise HTTPException(status_code=401, detail="Authentication required (Telegram Init Data missing)")

        user_data = auth.validate_init_data(init_data)
        user = crud.get_user_by_telegram_id(db, user_data["id"])
        if not user:
            raise HTTPException(status_code=401, detail="User not found")
            
        post = crud.get_post(db, post_id)
        if not post:
            raise HTTPException(status_code=404, detail="Post not found")
            
        if post.seller_id != user.id and user.role != "admin":
             raise HTTPException(status_code=403, detail="Not authorized")

        old_price = post.price
        updated_post = crud.update_post(db, post_id, updates)
        
        # PRICE ALERT NOTIFICATIONS
        if updates.price is not None and updates.price != old_price:
             try:
                 import httpx
                 from ..config import settings

                 favorited_users = crud.get_favorited_users(db, post_id)
                 if favorited_users:
                     api_base = f"https://api.telegram.org/bot{settings.BOT_TOKEN}"

                     if updates.price < old_price:
                         msg = (
                             f"📉 <b>Price Drop Alert!</b>\n\n"
                             f"The item <b>{updated_post.title}</b> is now cheaper!\n"
                             f"Original: {old_price} ETB\n"
                             f"Now: <b>{updated_post.price} ETB</b>\n\n"
                             f"Check it out in the app!"
                         )
                     else:
                         msg = (
                             f"📈 <b>Price Increase Alert!</b>\n\n"
                             f"The item <b>{updated_post.title}</b> price has changed.\n"
                             f"Was: {old_price} ETB\n"
                             f"Now: <b>{updated_post.price} ETB</b>\n\n"
                             f"Check it out in the app!"
                         )

                     async with httpx.AsyncClient(timeout=30.0) as client:
                         for fu in favorited_users:
                             try:
                                 await client.post(
                                     f"{api_base}/sendMessage",
                                     json={"chat_id": fu.telegram_id, "text": msg, "parse_mode": "HTML"}
                                 )
                             except:
                                 pass
             except Exception as notify_err:
                 print(f"Price alert failed: {notify_err}")

        return updated_post
    except Exception as e:
        if isinstance(e, HTTPException):
            raise e
        raise HTTPException(status_code=500, detail=str(e))

@router.delete("/{post_id}")
def delete_post(
    post_id: int,
    init_data: str = Header(..., alias="X-Telegram-Init-Data"),
    db: Session = Depends(database.get_db)
):
    try:
        user_data = auth.validate_init_data(init_data)
        user = crud.get_user_by_telegram_id(db, user_data["id"])
        if not user:
            raise HTTPException(status_code=401, detail="User not found")
            
        post = crud.get_post(db, post_id)
        if not post:
            raise HTTPException(status_code=404, detail="Post not found")
            
        if post.seller_id != user.id and user.role != "admin":
             raise HTTPException(status_code=403, detail="Not authorized")
             
        crud.delete_post(db, post_id)
        return {"message": "Post deleted"}
    except HTTPException:
        raise
    except Exception as e:
         raise HTTPException(status_code=500, detail=str(e))

@router.get("/user/{telegram_id}", response_model=List[schemas.Post])
def get_user_posts(
    telegram_id: int,
    db: Session = Depends(database.get_db)
):
    return crud.get_posts_by_telegram_id(db, telegram_id)

@router.post("/{post_id}/reactivate", response_model=schemas.Post)
def reactivate_post(
    post_id: int,
    bot_secret: str = Header(alias="X-Bot-Secret"),
    db: Session = Depends(database.get_db)
):
    from ..config import settings
    if bot_secret != settings.BOT_SECRET:
        raise HTTPException(status_code=403, detail="Invalid Bot Secret")
        
    post = crud.reactivate_post(db, post_id)
    if not post:
        raise HTTPException(status_code=404, detail="Post not found")
    return post

@router.post("/{post_id}/deactivate", response_model=schemas.Post)
def deactivate_post(
    post_id: int,
    bot_secret: str = Header(alias="X-Bot-Secret"),
    db: Session = Depends(database.get_db)
):
    from ..config import settings
    if bot_secret != settings.BOT_SECRET:
        raise HTTPException(status_code=403, detail="Invalid Bot Secret")
        
    post = crud.deactivate_post(db, post_id)
    if not post:
        raise HTTPException(status_code=404, detail="Post not found")
    return post

@router.delete("/{post_id}/bot_delete")
def bot_delete_post(
    post_id: int,
    bot_secret: str = Header(alias="X-Bot-Secret"),
    db: Session = Depends(database.get_db)
):
    from ..config import settings
    if bot_secret != settings.BOT_SECRET:
        raise HTTPException(status_code=403, detail="Invalid Bot Secret")
        
    success = crud.delete_post(db, post_id)
    if not success:
         raise HTTPException(status_code=404, detail="Post not found")
    return {"message": "Deleted"}

# Comments & Ratings
@router.get("/{post_id}/comments", response_model=List[schemas.CommentOut])
def get_comments(
    post_id: int,
    db: Session = Depends(database.get_db)
):
    comments = crud.get_comments(db, post_id)
    result = []
    for c in comments:
        comment_data = schemas.CommentOut(
            id=c.id,
            post_id=c.post_id,
            user_id=c.user_id,
            telegram_id=c.user.telegram_id if c.user else None,
            rating=c.rating,
            text=c.text,
            created_at=c.created_at,
            username=c.user.username if c.user else None
        )
        result.append(comment_data)
    return result

@router.post("/{post_id}/comments", response_model=schemas.CommentOut)
async def create_comment(
    post_id: int,
    comment: schemas.CommentCreate,
    init_data: str = Header(..., alias="X-Telegram-Init-Data"),
    db: Session = Depends(database.get_db)
):
    try:
        user_data = auth.validate_init_data(init_data)
        user = crud.get_user_by_telegram_id(db, user_data["id"])
        if not user:
            user_in = schemas.UserCreate(telegram_id=user_data["id"], username=user_data.get("username"), role="user")
            user = crud.create_user(db, user_in)

        # Validate rating
        if comment.rating < 1 or comment.rating > 5:
            raise HTTPException(status_code=400, detail="Rating must be between 1 and 5")

        # Check post exists
        post = crud.get_post(db, post_id)
        if not post:
            raise HTTPException(status_code=404, detail="Post not found")

        db_comment = crud.create_comment(db, post_id, user.id, comment.rating, comment.text)

        # Notify seller about the rating (edit existing notification if updating)
        try:
            from .. import models
            seller = db.query(models.User).filter(models.User.id == post.seller_id).first()
            if seller and seller.telegram_id and seller.telegram_id != user_data["id"]:
                from ..config import settings as app_settings
                import httpx, time

                is_update = db_comment.notification_message_id is not None
                stars = "⭐" * comment.rating
                header = "📝 <b>Rating Updated!</b>" if is_update else "📝 <b>New Rating on Your Listing!</b>"
                notification_text = (
                    f"{header}\n\n"
                    f"<b>{post.title}</b>\n"
                    f"Rating: {stars} ({comment.rating}/5)\n"
                )
                if comment.text:
                    notification_text += f'Review: "{comment.text}"\n'
                notification_text += f"\nBy: @{user.username}" if user.username else "\nBy: a buyer"

                web_app_url = app_settings.FRONTEND_URL
                if not web_app_url or "localhost" in web_app_url:
                    web_app_url = "https://marketplace-three-umber.vercel.app"

                timestamp = int(time.time())
                reply_markup = {
                    "inline_keyboard": [
                        [{"text": "👀 View Listing", "web_app": {"url": f"{web_app_url}/product/{post_id}?t={timestamp}"}}]
                    ]
                }

                api_base = f"https://api.telegram.org/bot{app_settings.BOT_TOKEN}"
                async with httpx.AsyncClient(timeout=10.0) as client:
                    if is_update:
                        # Edit the previous notification message
                        resp = await client.post(f"{api_base}/editMessageText", json={
                            "chat_id": db_comment.notification_chat_id,
                            "message_id": db_comment.notification_message_id,
                            "text": notification_text,
                            "parse_mode": "HTML",
                            "reply_markup": reply_markup
                        })
                        # If edit fails (message deleted etc), send a new one
                        if resp.status_code != 200:
                            resp = await client.post(f"{api_base}/sendMessage", json={
                                "chat_id": seller.telegram_id,
                                "text": notification_text,
                                "parse_mode": "HTML",
                                "reply_markup": reply_markup
                            })
                            resp_data = resp.json()
                            if resp_data.get("ok"):
                                db_comment.notification_message_id = resp_data["result"]["message_id"]
                                db_comment.notification_chat_id = seller.telegram_id
                                db.commit()
                    else:
                        # Send new notification
                        resp = await client.post(f"{api_base}/sendMessage", json={
                            "chat_id": seller.telegram_id,
                            "text": notification_text,
                            "parse_mode": "HTML",
                            "reply_markup": reply_markup
                        })
                        resp_data = resp.json()
                        if resp_data.get("ok"):
                            db_comment.notification_message_id = resp_data["result"]["message_id"]
                            db_comment.notification_chat_id = seller.telegram_id
                            db.commit()
        except Exception as notify_err:
            print(f"Failed to send rating notification: {notify_err}")

        return schemas.CommentOut(
            id=db_comment.id,
            post_id=db_comment.post_id,
            user_id=db_comment.user_id,
            telegram_id=user.telegram_id,
            rating=db_comment.rating,
            text=db_comment.text,
            created_at=db_comment.created_at,
            username=user.username
        )
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=401, detail=str(e))

@router.delete("/{post_id}/comments/{comment_id}")
def delete_comment(
    post_id: int,
    comment_id: int,
    init_data: str = Header(..., alias="X-Telegram-Init-Data"),
    db: Session = Depends(database.get_db)
):
    try:
        user_data = auth.validate_init_data(init_data)
        user = crud.get_user_by_telegram_id(db, user_data["id"])
        if not user:
            raise HTTPException(status_code=401, detail="User not found")

        comment = crud.get_comment_by_id(db, comment_id)
        if not comment:
            raise HTTPException(status_code=404, detail="Comment not found")

        # Only comment author or admin can delete
        if comment.user_id != user.id and user.role != "admin":
            raise HTTPException(status_code=403, detail="Not authorized")

        crud.delete_comment(db, comment_id)
        return {"message": "Comment deleted"}
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=401, detail=str(e))
