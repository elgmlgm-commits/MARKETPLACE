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
def approve_post(
    post_id: int,
    user_data: dict = Depends(verify_admin),
    db: Session = Depends(database.get_db)
):
    # Status updated to APPROVED. 
    return crud.update_post_status(db, post_id, "APPROVED")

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
