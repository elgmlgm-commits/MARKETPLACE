from fastapi import APIRouter, Depends, HTTPException, Header
from sqlalchemy.orm import Session
from typing import List, Optional, Annotated
from .. import crud, schemas, database, auth

router = APIRouter(prefix="/posts", tags=["posts"])




    # Notify Admins (Async)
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
                                 local_path = first_img.lstrip("/") 
                                 if os.path.exists(local_path):
                                     files = {"photo": open(local_path, "rb")}
                                     # Note: data=payload for multipart/form-data
                                     await client.post(f"{api_base}/sendPhoto", data=payload, files=files)
                                     sent_success = True
                                 else:
                                     # File missing
                                     payload["text"] = caption + "\n\n(Image missing on server)"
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

    return db_post

@router.get("/", response_model=List[schemas.Post])
def get_posts(
    category_id: Optional[int] = None,
    seller_id: Optional[int] = None,
    search: Optional[str] = None,
    min_price: Optional[float] = None,
    max_price: Optional[float] = None,
    skip: int = 0,
    limit: int = 20,
    db: Session = Depends(database.get_db)
):
    """
    Get generic approved posts for the marketplace.
    """
    return crud.get_posts(
        db, 
        category_id=category_id, 
        seller_id=seller_id, 
        search=search,
        min_price=min_price,
        max_price=max_price,
        status="APPROVED", 
        skip=skip, 
        limit=limit
    )

@router.get("/{post_id}", response_model=schemas.Post)
def get_post(
    post_id: int,
    db: Session = Depends(database.get_db)
):
    post = crud.get_post(db, post_id)
    if not post:
        raise HTTPException(status_code=404, detail="Post not found")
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
                # Option 1: Create on the fly? Or fail.
                # Usually user is created on /start.
                raise HTTPException(status_code=401, detail="User not registered")
            seller_id = user.id
        except Exception as e:
            raise HTTPException(status_code=401, detail=f"Invalid Init Data: {str(e)}")
    else:
        # ALLOW DEBUGGING: If no init_data, checking if we can find a default user or just create one?
        # Better: just set seller_id to 1 (if it exists) or fail with less severity for testing?
        # No, allowing unauthenticated posts is bad.
        # BUT user is stuck.
        # Let's return a specific error explaining "Please open in Telegram".
        raise HTTPException(status_code=401, detail="Authentication required. Please open this Mini App inside Telegram.")
        
    db_post = crud.create_post(db, post, seller_id=seller_id)

    # Notify Admins (Async)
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
        print(f"DEBUG: Admin IDs found: {admin_ids}")
        
        if not admin_ids:
            print("ERROR: No ADMIN_IDS found. Cannot send notification.")
            return db_post

        api_base = f"https://api.telegram.org/bot{settings.BOT_TOKEN}"
        print(f"DEBUG: Sending notification to API: {api_base.replace(settings.BOT_TOKEN, '***')}")

        # Handle Images
        first_img = db_post.images[0] if db_post.images else None
        payment_proof = db_post.payment_screenshot

        async with httpx.AsyncClient() as client:
            for admin_id in admin_ids:
                try:
                    print(f"DEBUG: Notifying Admin {admin_id}")
                    # 1. Product Notification
                    payload = {
                        "chat_id": admin_id,
                        "caption": caption,
                        "parse_mode": "HTML",
                        "reply_markup": json.dumps(kb)
                    }
                    
                    # Logic: If local file, open and upload. If URL/ID, send as parameter.
                    # We need to handle async file opening properly or just use synchronous open since it's small/rare.
                    # Using 'files' parameter in httpx.
                    
                    files = None
                    
                    if first_img:
                        if first_img.startswith("/"):
                             # Local File (e.g. /static/images/foo.jpg)
                             # Remove leading slash for os.path.join if needed, or use relative
                             local_path = first_img.lstrip("/") 
                             if os.path.exists(local_path):
                                 files = {"photo": open(local_path, "rb")}
                                 # When sending files, 'photo' param in JSON is ignored/conflicting?
                                 # Telegram API: multipart/form-data with 'photo' field.
                                 # We must NOT send JSON body for params if uploading files, usually.
                                 # We send data=payload.
                                 await client.post(f"{api_base}/sendPhoto", data=payload, files=files)
                             else:
                                 # Fallback to text if file missing
                                 payload["text"] = caption + "\n\n(Image missing on server)"
                                 del payload["caption"]
                                 await client.post(f"{api_base}/sendMessage", json=payload)
                        else:
                             # URL or File ID
                             payload["photo"] = first_img
                             await client.post(f"{api_base}/sendPhoto", json=payload)
                    else:
                        payload["text"] = caption
                        del payload["caption"]
                        await client.post(f"{api_base}/sendMessage", json=payload)

                    # 2. Payment Proof (Follow-up)
                    if payment_proof:
                        proof_payload = {
                            "chat_id": admin_id,
                            "caption": "💰 <b>Payment Verification Screenshot</b>",
                            "parse_mode": "HTML"
                        }
                        
                        pf_files = None
                        if payment_proof.startswith("/"):
                             local_path = payment_proof.lstrip("/")
                             if os.path.exists(local_path):
                                 pf_files = {"photo": open(local_path, "rb")}
                                 await client.post(f"{api_base}/sendPhoto", data=proof_payload, files=pf_files)
                             else:
                                 await client.post(f"{api_base}/sendMessage", json={"chat_id": admin_id, "text": "💰 Payment Proof missing on server"})
                        else:
                             proof_payload["photo"] = payment_proof
                             await client.post(f"{api_base}/sendPhoto", json=proof_payload)

                except Exception as ex:
                    print(f"Failed to notify admin {admin_id}: {ex}")

    except Exception as e:
        print(f"Notification Logic Failed: {e}")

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
    
    # Also create payment record
    # But wait, crud.create_post doesn't create payment.
    # We should probably do it separately or enhance this endpoint.
    return db_post

@router.put("/{post_id}", response_model=schemas.Post)
def update_post(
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
             
        return crud.update_post(db, post_id, updates)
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
    except Exception as e:
         raise HTTPException(status_code=401, detail=str(e))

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
