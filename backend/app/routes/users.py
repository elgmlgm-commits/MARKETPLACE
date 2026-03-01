from fastapi import APIRouter, Depends, HTTPException, Header
from sqlalchemy.orm import Session
from .. import crud, schemas, database, auth
from typing import Annotated, Optional

router = APIRouter(prefix="/users", tags=["users"])

@router.post("/auth", response_model=schemas.User)
def authenticate_telegram_user(
    init_data: Annotated[str, Header(alias="X-Telegram-Init-Data")],
    db: Session = Depends(database.get_db)
):
    """
    Validates Telegram WebApp initData and returns/creates the user.
    """
    user_data = auth.validate_init_data(init_data)
    telegram_id = user_data["id"]
    
    user = crud.get_user_by_telegram_id(db, telegram_id)
    fresh_username = user_data.get("username")

    if not user:
        user_in = schemas.UserCreate(
            telegram_id=telegram_id,
            username=fresh_username,
            role="user"
        )
        user = crud.create_user(db, user_in)
    elif fresh_username and user.username != fresh_username:
        # Keep username in sync with Telegram (users can change it)
        user.username = fresh_username
        db.commit()
        db.refresh(user)

    return user

@router.get("/me", response_model=schemas.User)
def get_me(
    init_data: Annotated[str, Header(alias="X-Telegram-Init-Data")],
    db: Session = Depends(database.get_db)
):
    user_data = auth.validate_init_data(init_data)
    user = crud.get_user_by_telegram_id(db, user_data["id"])
    if not user:
        raise HTTPException(status_code=404, detail="User not found")
    return user

@router.get("/payment-required")
def check_payment_required(
    init_data: Optional[str] = Header(None, alias="X-Telegram-Init-Data"),
    bot_secret: Optional[str] = Header(None, alias="X-Bot-Secret"),
    telegram_id: Optional[int] = None,
    db: Session = Depends(database.get_db)
):
    """Check if payment is required for this user to create a listing."""
    from ..config import settings

    user = None

    # Bot auth path
    if bot_secret and bot_secret == settings.BOT_SECRET and telegram_id:
        user = crud.get_user_by_telegram_id(db, telegram_id)
    elif init_data:
        user_data = auth.validate_init_data(init_data)
        user = crud.get_user_by_telegram_id(db, user_data["id"])
    else:
        raise HTTPException(status_code=401, detail="Authentication required")

    # Global setting
    global_required = crud.get_setting(db, "payment_required", "false") == "true"

    if not global_required:
        return {"required": False}

    # User-level exemption
    if user and getattr(user, "payment_exempt", False):
        return {"required": False}

    return {"required": True}

@router.post("/update-username")
def update_username(
    telegram_id: int,
    username: str,
    bot_secret: str = Header(..., alias="X-Bot-Secret"),
    db: Session = Depends(database.get_db)
):
    """Update user's username and all their old posts that have empty contact_info."""
    from ..config import settings
    from .. import models

    # Verify bot secret
    if bot_secret != settings.BOT_SECRET:
        raise HTTPException(status_code=401, detail="Invalid bot secret")

    # Get user
    user = crud.get_user_by_telegram_id(db, telegram_id)
    if not user:
        # Create user if doesn't exist
        user_in = schemas.UserCreate(
            telegram_id=telegram_id,
            username=username,
            role="user"
        )
        user = crud.create_user(db, user_in)
        return {"message": "User created", "updated_posts": 0}

    # Update user's username
    user.username = username

    # Update all posts by this user that have empty or None contact_info
    updated_count = db.query(models.Post).filter(
        models.Post.seller_id == user.id,
        (models.Post.contact_info == None) | (models.Post.contact_info == "") | (models.Post.contact_info == "None")
    ).update({"contact_info": username}, synchronize_session=False)

    db.commit()

    return {
        "message": "Username updated",
        "updated_posts": updated_count
    }
