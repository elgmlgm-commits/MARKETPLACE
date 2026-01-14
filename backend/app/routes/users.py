from fastapi import APIRouter, Depends, HTTPException, Header
from sqlalchemy.orm import Session
from .. import crud, schemas, database, auth
from typing import Annotated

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
    if not user:
        user_in = schemas.UserCreate(
            telegram_id=telegram_id,
            username=user_data.get("username"),
            role="user" # Default role
        )
        user = crud.create_user(db, user_in)
    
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
