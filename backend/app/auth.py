import hashlib
import hmac
import json
from urllib.parse import parse_qsl
from .config import settings
from fastapi import HTTPException

def validate_init_data(init_data: str) -> dict:
    """
    Validates Telegram WebApp initData.
    Returns the parsed user data if valid.
    Raises HTTPException if invalid.
    """
    if not init_data:
        raise HTTPException(status_code=401, detail="Missing initData")

    parsed_data = dict(parse_qsl(init_data))
    
    if "hash" not in parsed_data:
        raise HTTPException(status_code=401, detail="Invalid initData: missing hash")

    received_hash = parsed_data.pop("hash")
    
    # Sort keys alphabetically
    data_check_string = "\n".join(
        f"{k}={v}" for k, v in sorted(parsed_data.items())
    )

    # Calculate HMAC-SHA256
    secret_key = hmac.new(
        key=b"WebAppData", 
        msg=settings.BOT_TOKEN.encode(), 
        digestmod=hashlib.sha256
    ).digest()
    
    calculated_hash = hmac.new(
        key=secret_key, 
        msg=data_check_string.encode(), 
        digestmod=hashlib.sha256
    ).hexdigest()

    if calculated_hash != received_hash:
        raise HTTPException(status_code=403, detail="Invalid initData hash")

    # Parse nested user object
    if "user" in parsed_data:
        return json.loads(parsed_data["user"])
        
    return parsed_data
