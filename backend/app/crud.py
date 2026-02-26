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
    db_cat = models.Category(
        name=category.name, active=category.active,
        parent_id=category.parent_id, emoji=category.emoji
    )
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
        is_negotiable=post.is_negotiable,
        condition=post.condition,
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
    date_from: Optional[str] = None,
    date_to: Optional[str] = None,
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

    if date_from:
        from datetime import datetime
        try:
            dt_from = datetime.fromisoformat(date_from)
            query = query.filter(models.Post.created_at >= dt_from)
        except ValueError:
            pass

    if date_to:
        from datetime import datetime
        try:
            dt_to = datetime.fromisoformat(date_to)
            query = query.filter(models.Post.created_at <= dt_to)
        except ValueError:
            pass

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
        # Delete related records first (handles DBs without CASCADE)
        db.query(models.Comment).filter(models.Comment.post_id == post_id).delete()
        db.query(models.Favorite).filter(models.Favorite.post_id == post_id).delete()
        db.query(models.PostView).filter(models.PostView.post_id == post_id).delete()
        if post.payment:
            db.delete(post.payment)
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

# Analytics
def record_post_view(db: Session, post_id: int, user_id: int = None):
    view = models.PostView(post_id=post_id, user_id=user_id)
    db.add(view)
    db.commit()

def get_post_view_count(db: Session, post_id: int) -> int:
    return db.query(models.PostView).filter(models.PostView.post_id == post_id).count()

def get_analytics_summary(db: Session) -> dict:
    from sqlalchemy import func as sqlfunc
    total_users = db.query(models.User).count()
    total_posts = db.query(models.Post).count()
    total_views = db.query(models.PostView).count()
    pending_posts = db.query(models.Post).filter(models.Post.status == "PENDING").count()
    approved_posts = db.query(models.Post).filter(models.Post.status == "APPROVED").count()
    blocked_users = db.query(models.User).filter(models.User.is_blocked == True).count()
    active_sellers = db.query(sqlfunc.count(sqlfunc.distinct(models.Post.seller_id))).scalar() or 0

    # Recent users (last 10)
    recent_users = db.query(models.User).order_by(models.User.created_at.desc()).limit(10).all()

    # Top viewed posts
    top_viewed = (
        db.query(
            models.Post.id,
            models.Post.title,
            models.Post.price,
            sqlfunc.count(models.PostView.id).label("views")
        )
        .join(models.PostView, models.PostView.post_id == models.Post.id)
        .group_by(models.Post.id)
        .order_by(sqlfunc.count(models.PostView.id).desc())
        .limit(10)
        .all()
    )

    return {
        "total_users": total_users,
        "total_posts": total_posts,
        "total_views": total_views,
        "pending_posts": pending_posts,
        "approved_posts": approved_posts,
        "blocked_users": blocked_users,
        "active_sellers": active_sellers,
        "recent_users": recent_users,
        "top_viewed_posts": [
            {"id": r.id, "title": r.title, "price": r.price, "views": r.views}
            for r in top_viewed
        ]
    }

# User Management
def get_all_users(db: Session, search: str = None, skip: int = 0, limit: int = 50):
    from sqlalchemy import func as sqlfunc
    query = db.query(
        models.User,
        sqlfunc.count(models.Post.id).label("post_count")
    ).outerjoin(models.Post, models.Post.seller_id == models.User.id).group_by(models.User.id)

    if search:
        query = query.filter(models.User.username.ilike(f"%{search}%"))

    results = query.order_by(models.User.created_at.desc()).offset(skip).limit(limit).all()
    users = []
    for user, post_count in results:
        user.post_count = post_count
        users.append(user)
    return users

def update_user_role(db: Session, user_id: int, role: str):
    user = db.query(models.User).filter(models.User.id == user_id).first()
    if user:
        user.role = role
        db.commit()
        db.refresh(user)
    return user

def toggle_user_block(db: Session, user_id: int):
    user = db.query(models.User).filter(models.User.id == user_id).first()
    if user:
        user.is_blocked = not user.is_blocked
        db.commit()
        db.refresh(user)
    return user

def toggle_payment_exempt(db: Session, user_id: int):
    user = db.query(models.User).filter(models.User.id == user_id).first()
    if user:
        user.payment_exempt = not user.payment_exempt
        db.commit()
        db.refresh(user)
    return user

# Comments
def create_comment(db: Session, post_id: int, user_id: int, rating: int, text: str = None):
    # Check if user already rated this post
    existing = db.query(models.Comment).filter(
        models.Comment.post_id == post_id,
        models.Comment.user_id == user_id
    ).first()

    if existing:
        # Update existing rating instead of creating new one
        existing.rating = rating
        existing.text = text
        db.commit()
        db.refresh(existing)
        return existing

    # Create new comment
    comment = models.Comment(post_id=post_id, user_id=user_id, rating=rating, text=text)
    db.add(comment)
    db.commit()
    db.refresh(comment)
    return comment

def get_comments(db: Session, post_id: int):
    return db.query(models.Comment).filter(models.Comment.post_id == post_id).order_by(models.Comment.created_at.desc()).all()

def get_comment_stats(db: Session, post_id: int) -> dict:
    from sqlalchemy import func as sqlfunc
    result = db.query(
        sqlfunc.count(models.Comment.id),
        sqlfunc.avg(models.Comment.rating)
    ).filter(models.Comment.post_id == post_id).first()
    return {
        "comment_count": result[0] or 0,
        "average_rating": round(float(result[1]), 1) if result[1] else 0.0
    }

def delete_comment(db: Session, comment_id: int):
    comment = db.query(models.Comment).filter(models.Comment.id == comment_id).first()
    if comment:
        db.delete(comment)
        db.commit()
        return True
    return False

def get_comment_by_id(db: Session, comment_id: int):
    return db.query(models.Comment).filter(models.Comment.id == comment_id).first()

# Settings
def get_setting(db: Session, key: str, default: str = None) -> str:
    setting = db.query(models.Setting).filter(models.Setting.key == key).first()
    return setting.value if setting else default

def get_all_settings(db: Session):
    return db.query(models.Setting).all()

def update_setting(db: Session, key: str, value: str):
    setting = db.query(models.Setting).filter(models.Setting.key == key).first()
    if setting:
        setting.value = value
    else:
        setting = models.Setting(key=key, value=value)
        db.add(setting)
    db.commit()
    return setting
