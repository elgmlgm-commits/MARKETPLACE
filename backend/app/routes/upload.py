from fastapi import APIRouter, UploadFile, File, HTTPException
import httpx
from ..config import settings, get_admin_ids

router = APIRouter(prefix="/upload", tags=["upload"])

@router.post("/")
async def upload_file(file: UploadFile = File(...)):
    allowed_extensions = {"jpg", "jpeg", "png", "gif", "webp"}
    file_extension = file.filename.rsplit(".", 1)[-1].lower() if "." in file.filename else ""
    if file_extension not in allowed_extensions:
        raise HTTPException(status_code=400, detail=f"File type not allowed. Use: {', '.join(allowed_extensions)}")

    # Use first admin's chat as storage destination
    admin_ids = get_admin_ids()
    if not admin_ids:
        raise HTTPException(status_code=500, detail="No ADMIN_IDS configured for image storage")

    storage_chat_id = admin_ids[0]
    api_base = f"https://api.telegram.org/bot{settings.BOT_TOKEN}"

    try:
        file_content = await file.read()
        async with httpx.AsyncClient(timeout=30.0) as client:
            resp = await client.post(
                f"{api_base}/sendPhoto",
                data={"chat_id": storage_chat_id, "caption": "📸 Marketplace Upload"},
                files={"photo": (file.filename, file_content, file.content_type or "image/jpeg")}
            )

        if resp.status_code != 200:
            raise HTTPException(status_code=502, detail=f"Telegram upload failed: {resp.text}")

        result = resp.json()
        if not result.get("ok"):
            raise HTTPException(status_code=502, detail=f"Telegram API error: {result}")

        # Get the highest resolution photo (last in the array)
        photos = result["result"]["photo"]
        file_id = photos[-1]["file_id"]
        message_id = result["result"]["message_id"]

        # Delete the message so admin doesn't see it (file_id persists on Telegram servers)
        async with httpx.AsyncClient(timeout=10.0) as client:
            await client.post(
                f"{api_base}/deleteMessage",
                json={"chat_id": storage_chat_id, "message_id": message_id}
            )

        return {
            "filename": file_id,
            "url": file_id
        }
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Upload failed: {str(e)}")
