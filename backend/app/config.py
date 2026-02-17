import os
from pydantic_settings import BaseSettings
from typing import Optional

class Settings(BaseSettings):
    BOT_TOKEN: str
    ADMIN_IDS: str
    CHANNEL_ID: Optional[str] = None # Required for notifications
    DATABASE_URL: str = "sqlite:///./marketplace.db"
    SECRET_KEY: str = "supersecretkey"
    ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 30
    BOT_SECRET: str = "supersecretbotkey" # Shared secret for Bot <-> Backend
    BOT_USERNAME: str = ""  # Bot username without @, e.g. "ShopteraBot"
    BACKEND_URL: str = "http://localhost:8000"
    FRONTEND_URL: str = "http://localhost:5173"

    class Config:
        env_file = "../.env"

settings = Settings()

# Auto-fetch bot username from Telegram API if not set
_bot_username_cache = None

def get_bot_username():
    global _bot_username_cache
    if settings.BOT_USERNAME:
        return settings.BOT_USERNAME
    if _bot_username_cache:
        return _bot_username_cache
    try:
        import httpx
        resp = httpx.get(f"https://api.telegram.org/bot{settings.BOT_TOKEN}/getMe", timeout=5.0)
        data = resp.json()
        if data.get("ok"):
            _bot_username_cache = data["result"]["username"]
            return _bot_username_cache
    except Exception as e:
        print(f"Failed to fetch bot username: {e}")
    return ""

def get_admin_ids():
    return [int(x.strip()) for x in settings.ADMIN_IDS.split(",")]
