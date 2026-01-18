from pydantic import BaseModel
from typing import List, Optional, Any
from datetime import datetime

# Category Schemas
class CategoryBase(BaseModel):
    name: str
    active: bool = True

class CategoryCreate(CategoryBase):
    pass

class Category(CategoryBase):
    id: int

    class Config:
        from_attributes = True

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

    class Config:
        from_attributes = True
