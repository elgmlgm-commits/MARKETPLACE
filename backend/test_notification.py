
import asyncio
import os
import httpx
from dotenv import load_dotenv

# Load env variables
load_dotenv("../.env")

async def test_notify():
    token = os.getenv("BOT_TOKEN")
    admin_ids_str = os.getenv("ADMIN_IDS", "")
    backend_url = os.getenv("BACKEND_URL", "NOT_SET")

    print(f"--- CONFIG DEBUG ---")
    print(f"BOT_TOKEN: {'Found (Starts with ' + token[:4] + ')' if token else 'MISSING'}")
    print(f"ADMIN_IDS Raw: '{admin_ids_str}'")
    print(f"BACKEND_URL: '{backend_url}'")
    print(f"--------------------")

    if not token:
        print("❌ CRITICAL: BOT_TOKEN is missing.")
        return

    try:
        admin_ids = [int(x.strip()) for x in admin_ids_str.split(",") if x.strip()]
    except Exception as e:
        print(f"❌ CRITICAL: Could not parse ADMIN_IDS: {e}")
        return

    if not admin_ids:
        print("❌ CRITICAL: No admin IDs parsed.")
        return

    print(f"✅ Parsed {len(admin_ids)} Admin IDs: {admin_ids}")

    async with httpx.AsyncClient() as client:
        for admin_id in admin_ids:
            print(f"Attempting to message {admin_id}...")
            url = f"https://api.telegram.org/bot{token}/sendMessage"
            payload = {
                "chat_id": admin_id,
                "text": "🔔 Test Notification from Marketplace Backend Debugger!"
            }
            try:
                resp = await client.post(url, json=payload)
                if resp.status_code == 200:
                    print(f"   ✅ Success! Message sent to {admin_id}")
                else:
                    print(f"   ❌ Failed (Status {resp.status_code}): {resp.text}")
            except Exception as e:
                print(f"   ❌ Exception: {e}")

if __name__ == "__main__":
    asyncio.run(test_notify())
