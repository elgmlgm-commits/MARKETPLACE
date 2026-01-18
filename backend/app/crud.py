from sqlalchemy.orm import Session
from . import models, schemas
from typing import List, Optional

# User
def get_user_by_telegram_id(db: Session, telegram_id: int):
    return db.query(models.User).filter(models.User.telegram_id == telegram_id).first()

def create_user(db: Session, user: schemas.UserCreate):
    db_user = models.User(
        telegram_id=user.telegram_id,
        username=user.username,
        role=user.role
    )
    db.add(db_user)
    db.commit()
    db.refresh(db_user)
    return db_user

def get_all_active_users(db: Session):
    """Get all non-blocked users for broadcasting notifications"""
    return db.query(models.User).filter(models.User.is_blocked == False).all()

# Category
def get_categories(db: Session, active_only: bool = True):
    query = db.query(models.Category)
    if active_only:
        query = query.filter(models.Category.active == True)
    return query.all()

def create_category(db: Session, category: schemas.CategoryCreate):
    db_cat = models.Category(name=category.name, active=category.active)
    db.add(db_cat)
    db.commit()
    db.refresh(db_cat)
    return db_cat

# Post
def create_post(db: Session, post: schemas.PostCreate, seller_id: int):
    # Create the post
    db_post = models.Post(
        seller_id=seller_id,
        category_id=post.category_id,
        title=post.title,
        price=post.price,
        description=post.description,
        images=post.images,
        contact_info=post.contact_info,
        seller_name=post.seller_name,
        phone=post.phone,
        payment_screenshot=post.payment_screenshot,
        status="PENDING"
    )
    db.add(db_post)
    db.commit()
    db.refresh(db_post)

    # Create Payment if screenshot provided
    if post.payment_screenshot:
        db_payment = models.Payment(
            post_id=db_post.id,
            screenshot_file_id=post.payment_screenshot
        )
        db.add(db_payment)
        db.commit()
        db.refresh(db_post)

    db.refresh(db_post)
    
    # Eager load relationships for notification usage
    db.refresh(db_post, attribute_names=['category', 'seller'])

    return db_post

def get_posts(
    db: Session, 
    category_id: Optional[int] = None, 
    seller_id: Optional[int] = None, 
    search: Optional[str] = None,
    min_price: Optional[float] = None,
    max_price: Optional[float] = None,
    status: Optional[str] = "APPROVED",
    limit: int = 20, 
    skip: int = 0
):
    query = db.query(models.Post)
    
    if status and status != "ALL":
        query = query.filter(models.Post.status == status)
    if category_id:
        query = query.filter(models.Post.category_id == category_id)
    if seller_id:
        query = query.filter(models.Post.seller_id == seller_id)
        
    if search:
        query = query.filter(models.Post.title.ilike(f"%{search}%"))
        
    if min_price is not None:
        query = query.filter(models.Post.price >= min_price)
        
    if max_price is not None:
        query = query.filter(models.Post.price <= max_price)
        
    return query.order_by(models.Post.created_at.desc()).offset(skip).limit(limit).all()

def get_post(db: Session, post_id: int):
    return db.query(models.Post).filter(models.Post.id == post_id).first()

def update_post_status(db: Session, post_id: int, status: str, reason: str = None, channel_id: int = None):
    post = get_post(db, post_id)
    if post:
        post.status = status
        if reason:
            post.rejection_reason = reason
        if channel_id:
            post.channel_message_id = channel_id
        db.commit()
        db.refresh(post)
    return post

# Payment
    db.add(db_payment)
    db.commit()
    db.refresh(db_payment)
    return db_payment

def update_post(db: Session, post_id: int, updates: schemas.PostUpdate):
    post = get_post(db, post_id)
    if not post:
        return None
    
    update_data = updates.dict(exclude_unset=True)

    # Handle Payment Update specifically
    payment_screenshot = update_data.pop('payment_screenshot', None)
    if payment_screenshot:
        # Check if payment exists
        if post.payment:
             post.payment.screenshot_file_id = payment_screenshot
        else:
             db_payment = models.Payment(post_id=post_id, screenshot_file_id=payment_screenshot)
             db.add(db_payment)

    for key, value in update_data.items():
        setattr(post, key, value)
    
    db.commit()
    db.refresh(post)
    return post

def get_posts_by_telegram_id(db: Session, telegram_id: int):
    user = get_user_by_telegram_id(db, telegram_id)
    if not user:
        return []
    return db.query(models.Post).filter(models.Post.seller_id == user.id).order_by(models.Post.created_at.desc()).all()

def reactivate_post(db: Session, post_id: int):
    post = get_post(db, post_id)
    if not post:
        return None
    
    from sqlalchemy.sql import func
    post.status = "APPROVED"
    post.created_at = func.now() 
    
    db.commit()
    db.refresh(post)
    return post

def deactivate_post(db: Session, post_id: int):
    post = get_post(db, post_id)
    if not post:
        return None
    
    post.status = "HIDDEN"
    db.commit()
    db.refresh(post)
    return post

def delete_post(db: Session, post_id: int):
    post = get_post(db, post_id)
    if post:
        db.delete(post)
        db.commit()
        return True
    return False

# Favorites
def toggle_favorite(db: Session, user_id: int, post_id: int):
    fav = db.query(models.Favorite).filter(
        models.Favorite.user_id == user_id,
        models.Favorite.post_id == post_id
    ).first()
    
    if fav:
        db.delete(fav)
        db.commit()
        return False # Removed
    else:
        fav = models.Favorite(user_id=user_id, post_id=post_id)
        db.add(fav)
        db.commit()
        return True # Added

def get_favorites(db: Session, user_id: int):
    # Join Payload: Return Post objects
    return db.query(models.Post).join(models.Favorite).filter(models.Favorite.user_id == user_id).all()

def get_favorited_users(db: Session, post_id: int):
    return db.query(models.User).join(models.Favorite).filter(models.Favorite.post_id == post_id).all()
