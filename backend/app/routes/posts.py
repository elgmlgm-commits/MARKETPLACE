from fastapi import APIRouter, Depends, HTTPException, Header
from sqlalchemy.orm import Session
from typing import List, Optional, Annotated
from .. import crud, schemas, database, auth

router = APIRouter(prefix="/posts", tags=["posts"])


@router.get("/categories", response_model=List[schemas.Category])
def get_categories(db: Session = Depends(database.get_db)):
    return crud.get_categories(db)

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
def create_post(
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
        raise HTTPException(status_code=401, detail="Not authenticated (Missing Init Data)")
        
    return crud.create_post(db, post, seller_id=seller_id)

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
