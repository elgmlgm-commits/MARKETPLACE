from pydantic import BaseModel
from typing import List, Optional, Any
from datetime import datetime

# Category Schemas
class CategoryBase(BaseModel):
    name: str
    active: bool = True

class CategoryCreate(CategoryBase):
    parent_id: Optional[int] = None
    emoji: Optional[str] = None

class Category(CategoryBase):
    id: int
    parent_id: Optional[int] = None
    emoji: Optional[str] = None

    class Config:
        from_attributes = True

class CategoryWithChildren(Category):
    children: List[Category] = []

# User Schemas
class UserBase(BaseModel):
    telegram_id: int
    username: Optional[str] = None
    role: str = "user"

class UserCreate(UserBase):
    pass

class User(UserBase):
    id: int
    is_blocked: bool
    payment_exempt: Optional[bool] = False
    created_at: datetime
    
    class Config:
        from_attributes = True

# Payment Schemas
class PaymentBase(BaseModel):
    screenshot_file_id: str

class PaymentCreate(PaymentBase):
    post_id: int

class Payment(PaymentBase):
    id: int
    post_id: int
    verified_by_admin_id: Optional[int]
    verified_at: Optional[datetime]

    class Config:
        from_attributes = True

# Post Schemas
class PostBase(BaseModel):
    title: str
    price: float
    is_negotiable: bool = False
    condition: Optional[str] = None  # brand_new, like_new, good, fair, for_parts
    description: str
    images: List[str]
    contact_info: str
    seller_name: Optional[str] = None
    phone: Optional[str] = None
    category_id: int

class PostCreate(PostBase):
    payment_screenshot: Optional[str] = None

class PostUpdate(BaseModel):
    title: Optional[str] = None
    price: Optional[float] = None
    is_negotiable: Optional[bool] = None
    condition: Optional[str] = None
    description: Optional[str] = None
    contact_info: Optional[str] = None
    seller_name: Optional[str] = None
    phone: Optional[str] = None
    images: Optional[List[str]] = None
    status: Optional[str] = None # Admin only really, but maybe seller can "close" it?
    payment_screenshot: Optional[str] = None

class Post(PostBase):
    id: int
    seller_id: int
    status: str
    rejection_reason: Optional[str]
    channel_message_id: Optional[int]
    created_at: datetime
    updated_at: Optional[datetime]
    seller: User
    category: Category
    payment: Optional[Payment] = None
    payment_screenshot: Optional[str] = None
    is_favorited: Optional[bool] = False
    view_count: Optional[int] = 0
    comment_count: Optional[int] = 0
    average_rating: Optional[float] = 0.0

    class Config:
        from_attributes = True

# Admin Schemas
class UserAdmin(User):
    post_count: Optional[int] = 0

class BroadcastMessage(BaseModel):
    message: str

class SettingUpdate(BaseModel):
    key: str
    value: str

class SettingResponse(BaseModel):
    key: str
    value: str

    class Config:
        from_attributes = True

# Comment Schemas
class CommentCreate(BaseModel):
    rating: int  # 1-5
    text: Optional[str] = None

class CommentOut(BaseModel):
    id: int
    post_id: int
    user_id: int
    telegram_id: Optional[int] = None
    rating: int
    text: Optional[str] = None
    created_at: datetime
    username: Optional[str] = None

    class Config:
        from_attributes = True

class AnalyticsSummary(BaseModel):
    total_users: int = 0
    total_posts: int = 0
    total_views: int = 0
    pending_posts: int = 0
    approved_posts: int = 0
    blocked_users: int = 0
    active_sellers: int = 0
    recent_users: List[User] = []
    top_viewed_posts: List[Any] = []
