import os
import logging
import aiohttp
from telegram import Update, InlineKeyboardButton, InlineKeyboardMarkup
from telegram.ext import Application, CommandHandler, MessageHandler, filters, ContextTypes, ConversationHandler, CallbackQueryHandler
from dotenv import load_dotenv

load_dotenv("../.env")

# Logging
logging.basicConfig(
    format='%(asctime)s - %(name)s - %(levelname)s - %(message)s',
    level=logging.INFO
)

BOT_TOKEN = os.getenv("BOT_TOKEN")
BACKEND_URL = os.getenv("BACKEND_URL", "http://localhost:8000")
ADMIN_IDS = [int(x.strip()) for x in os.getenv("ADMIN_IDS", "").split(",") if x.strip()]

# States
CATEGORY, TITLE, PRICE, DESCRIPTION, IMAGES, USERNAME, PHONE, PAYMENT = range(8)

async def start(update: Update, context: ContextTypes.DEFAULT_TYPE):
    """/start command"""
    user = update.effective_user
    web_app_url = os.getenv("FRONTEND_URL", "http://localhost:5173")
    logging.info(f"DEBUG: Web App URL is: {web_app_url}")
    
    if web_app_url.startswith("https"):
        button = InlineKeyboardButton("🛍️ Open Store", web_app={"url": web_app_url})
    else:
        # Localhost/HTTP fallback
        # Telegram might reject 'localhost', so we try 127.0.0.1 or just warn
        safe_url = web_app_url.replace("localhost", "127.0.0.1")
        button = InlineKeyboardButton("🛍️ Open Store (Browser)", url=safe_url)
        
    from telegram import MenuButtonWebApp, WebAppInfo, ReplyKeyboardMarkup, KeyboardButton

    # 1. Set Persistent "Menu Button" (Bottom Left)
    if web_app_url.startswith("https"):
        await context.bot.set_chat_menu_button(
            chat_id=update.effective_chat.id,
            menu_button=MenuButtonWebApp(text="Shop Now", web_app=WebAppInfo(url=web_app_url))
        )

    # 2. Set Persistent Keyboard (Input Area) -> "Open Store" and "Sell Item"
    # WebApp only works in ReplyKeyboard if expected, but usually Inline is better for WebApps invoked from chat.
    # However, user wants "always shown". A ReplyKeyboard is the best way.
    # Note: WebApp buttons in ReplyMarkup are supported.
    
    reply_cw = None
    if web_app_url.startswith("https"):
        # Persistent Bottom Keyboard
        kb = [
            [KeyboardButton("🛍️ Open Store", web_app=WebAppInfo(url=web_app_url))],
            [KeyboardButton("➕ Sell Item")] # We can handle text "➕ Sell Item" to trigger /sell
        ]
        reply_cw = ReplyKeyboardMarkup(kb, resize_keyboard=True, persistent=True)
    
    # Send Welcome Message
    await update.message.reply_text(
        f"Hello {user.first_name}! Welcome to the Marketplace Bot.\nUse /sell to list a new item.",
        reply_markup=reply_cw
    )

async def sell(update: Update, context: ContextTypes.DEFAULT_TYPE):
    """Start selling flow"""
    # Fetch categories from API
    async with aiohttp.ClientSession() as session:
        async with session.get(f"{BACKEND_URL}/posts/categories") as resp:
            if resp.status == 200:
                categories = await resp.json()
                # Store full category list to validate later if needed
                context.user_data['categories'] = {c['name']: c['id'] for c in categories}
            else:
                await update.message.reply_text("Error fetching categories. Please try again later.")
                return ConversationHandler.END

    if not context.user_data.get('categories'):
        await update.message.reply_text("No categories available. Contact admin.")
        return ConversationHandler.END

    keyboard = [[InlineKeyboardButton(name, callback_data=name)] for name in context.user_data['categories'].keys()]
    reply_markup = InlineKeyboardMarkup(keyboard)
    
    await update.message.reply_text("Select a category:", reply_markup=reply_markup)
    return CATEGORY

async def category_callback(update: Update, context: ContextTypes.DEFAULT_TYPE):
    query = update.callback_query
    await query.answer()
    
    category_name = query.data
    context.user_data['category_id'] = context.user_data['categories'][category_name]
    
    await query.edit_message_text(f"Selected category: {category_name}")
    await query.message.reply_text("Enter item Title:")
    return TITLE

async def title(update: Update, context: ContextTypes.DEFAULT_TYPE):
    context.user_data['title'] = update.message.text
    await update.message.reply_text("Enter Price (numbers only):")
    return PRICE

async def price(update: Update, context: ContextTypes.DEFAULT_TYPE):
    try:
        price = float(update.message.text)
        context.user_data['price'] = price
        await update.message.reply_text("Enter Description:")
        return DESCRIPTION
    except ValueError:
        await update.message.reply_text("Invalid price. Please enter a number.")
        return PRICE

async def description(update: Update, context: ContextTypes.DEFAULT_TYPE):
    context.user_data['description'] = update.message.text
    await update.message.reply_text("Upload an image of the item (Send ONE photo):")
    return IMAGES

async def images(update: Update, context: ContextTypes.DEFAULT_TYPE):
    try:
        # Check if photo (compressed) or document (uncompressed image)
        if update.message.photo:
            file_id = update.message.photo[-1].file_id
            name_suffix = ".jpg"
        elif update.message.document:
            file_id = update.message.document.file_id
            # Try to preserve extension or default to .jpg
            name_suffix = f"_{update.message.document.file_name}" if update.message.document.file_name else ".jpg"
        else:
             await update.message.reply_text("Please send an image.")
             return IMAGES

        file = await context.bot.get_file(file_id)
        
        # We NO LONGER download to disk (Ephemeral Storage Issue).
        # We just store the FILE ID and use the Proxy.
        context.user_data['image_path'] = file_id # Store ID as path
        
        await update.message.reply_text("Image received. Enter Telegram Username (start with @) or send /skip if you don't have one:")
        return USERNAME
    except Exception as e:
        logging.error(f"Error handling image: {e}")
        await update.message.reply_text(f"❌ Error processing image: {e}")
        return ConversationHandler.END

async def username_state(update: Update, context: ContextTypes.DEFAULT_TYPE):
    text = update.message.text
    if text == '/skip':
        # Use simple logic: if they have one, use it. If not, empty string.
        username = update.effective_user.username
        context.user_data['contact_info'] = username if username else ""
        if not username:
             await update.message.reply_text("No username found. Detailed contact info will rely on Phone Number.")
    else:
        # Normalize: ensure no @, only raw username
        context.user_data['contact_info'] = text.replace('@', '')
    
    await update.message.reply_text("Enter Phone Number (Required):")
    return PHONE

async def phone_state(update: Update, context: ContextTypes.DEFAULT_TYPE):
    phone = update.message.text
    if not phone or len(phone) < 9:
         await update.message.reply_text("Please enter a valid phone number (e.g. 0911223344):")
         return PHONE
         
    context.user_data['phone'] = phone
    await update.message.reply_text(
        "Almost done! Please pay 100 ETB to Account: 1000123456789 (CBE).\n"
        "Then upload the payment screenshot."
    )
    return PAYMENT

async def payment(update: Update, context: ContextTypes.DEFAULT_TYPE):
    await update.message.reply_text("Submitting your post...")
    
    try:
        # Pament Screenshot logic...
        if update.message.photo:
            file_id = update.message.photo[-1].file_id
        elif update.message.document:
            file_id = update.message.document.file_id
        else:
            await update.message.reply_text("Please send an image.")
            return PAYMENT

        # Store ID for Admin Notification
        context.user_data['payment_screenshot_id'] = file_id

        # 1. Product Image: Construct Proxy URL
        product_image_id = context.user_data.get('image_path')
        product_image_url = f"/proxy/image/{product_image_id}" if product_image_id else ""
        
        # 3. Create Post
        telegram_id = update.effective_user.id
        username = update.effective_user.username
        
        post_data_json = {
            "title": context.user_data['title'],
            "price": context.user_data['price'],
            "description": context.user_data['description'],
            "images": [product_image_url],
            "contact_info": context.user_data['contact_info'],
            "phone": context.user_data.get('phone'),
            "category_id": context.user_data['category_id']
        }

        async with aiohttp.ClientSession() as session:
             async with session.post(
                 f"{BACKEND_URL}/posts/bot_create",
                 json=post_data_json,
                 params={"telegram_id": telegram_id, "username": username or ""},
                 headers={"X-Bot-Secret": os.getenv("BOT_SECRET", "supersecretbotkey")}
             ) as resp:
                 if resp.status == 200:
                     post_resp = await resp.json()
                     post_id = post_resp['id']
                     
                     # Notify Admins
                     for admin_id in ADMIN_IDS:
                         caption = (
                             f"🆕 New Submission #{post_id}\n"
                             f"📦 <b>{context.user_data['title']}</b>\n"
                             f"💰 {context.user_data['price']} ETB\n"
                             f"👤 @{username}\n\n"
                             "<i>Review this post.</i>"
                         )
                         keyboard = [
                             [
                                 InlineKeyboardButton("✅ Approve", callback_data=f"approve_{post_id}"),
                                 InlineKeyboardButton("❌ Reject", callback_data=f"reject_{post_id}")
                             ]
                         ]
                         
                         try:
                             # Send payment screenshot directly using file_id
                             await context.bot.send_photo(
                                 chat_id=admin_id, 
                                 photo=context.user_data['payment_screenshot_id'],
                                 caption=caption,
                                 parse_mode="HTML",
                                 reply_markup=InlineKeyboardMarkup(keyboard)
                             )
                         except Exception as e:
                             logging.error(f"Failed to send admin notification: {e}")
                         
                     await update.message.reply_text("✅ Post submitted successfully! Waiting for admin approval.\nUse /start to go back.")
                 else:
                     error_text = await resp.text()
                     logging.error(f"Backend Error: {resp.status} - {error_text}")
                     await update.message.reply_text(f"❌ Failed to create post on server. Status: {resp.status}, Error: {error_text}")

        # No Cleanup needed (No temp files)

    except Exception as e:
        logging.error(f"Error submitting post: {e}")
        await update.message.reply_text("❌ Failed to submit post.")

    return ConversationHandler.END

        # Store ID for Admin Notification
        context.user_data['payment_screenshot_id'] = file_id

        # 1. Product Image ID (No upload needed)
        product_image_id = context.user_data.get('image_path')
        # Format as Proxy URL or just ID? Backend stores "images" list. 
        # If we store "file_id", Frontend won't know it's not a URL.
        # Let's store the PROXY URL directly in the DB!
        # URL = f"/proxy/image/{file_id}" -> but needs base URL.
        # Or store "tg_file_id:XXXX".
        # Let's store the FULL Proxy URL to make Frontend dumb.
        product_image_url = f"/proxy/image/{product_image_id}"
        
        # 2. Upload Payment Screenshot (download first)
        payment_file = await context.bot.get_file(context.user_data['payment_screenshot_id'])
        payment_path = f"pay_{context.user_data['payment_screenshot_id']}.jpg"
        await payment_file.download_to_drive(payment_path)
        
        payment_screenshot_url = ""
        async with aiohttp.ClientSession() as session:
             with open(payment_path, 'rb') as f:
                data = aiohttp.FormData()
                data.add_field('file', f, filename=payment_path, content_type='image/jpeg')
                async with session.post(f"{BACKEND_URL}/upload/", data=data) as resp:
                    if resp.status == 200:
                         res_json = await resp.json()
                         payment_screenshot_url = res_json['url']

        # 3. Create Post
        telegram_id = update.effective_user.id
        username = update.effective_user.username
        
        post_data_json = {
            "title": context.user_data['title'],
            "price": context.user_data['price'],
            "description": context.user_data['description'],
            "images": [product_image_url],
            "contact_info": context.user_data['contact_info'],
            "phone": context.user_data.get('phone'),
            "category_id": context.user_data['category_id']
        }

        async with aiohttp.ClientSession() as session:
             async with session.post(
                 f"{BACKEND_URL}/posts/bot_create",
                 json=post_data_json,
                 params={"telegram_id": telegram_id, "username": username or ""},
                 headers={"X-Bot-Secret": os.getenv("BOT_SECRET", "supersecretbotkey")}
             ) as resp:
                 if resp.status == 200:
                     post_resp = await resp.json()
                     post_id = post_resp['id']
                     
                     # Create Payment Record
                     payment_json = {
                         "post_id": post_id,
                         "screenshot_file_id": context.user_data['payment_screenshot_id']
                     }
                     # We need an endpoint for payment creation too or just do it in bot_create?
                     # Let's simplify and assume bot_create handled it? No, it didn't.
                     # I'll enable a /payments/ endpoint or just leave it abstract for now.
                     
                     # Notify Admins with Payload
                     for admin_id in ADMIN_IDS:
                         caption = (
                             f"🆕 New Submission #{post_id}\n"
                             f"📦 <b>{context.user_data['title']}</b>\n"
                             f"💰 {context.user_data['price']} ETB\n"
                             f"👤 @{username}\n\n"
                             "<i>Review this post.</i>"
                         )
                         keyboard = [
                             [
                                 InlineKeyboardButton("✅ Approve", callback_data=f"approve_{post_id}"),
                                 InlineKeyboardButton("❌ Reject", callback_data=f"reject_{post_id}")
                             ]
                         ]
                         
                         # Use local file to avoid "Document as Photo" error
                         with open(payment_path, 'rb') as f:
                             await context.bot.send_photo(
                                 chat_id=admin_id, 
                                 photo=f,
                                 caption=caption,
                                 parse_mode="HTML",
                                 reply_markup=InlineKeyboardMarkup(keyboard)
                             )
                         
                     await update.message.reply_text("✅ Post submitted successfully! Waiting for admin approval.")
                 else:
                     error_text = await resp.text()
                     logging.error(f"Backend Error: {resp.status} - {error_text}")
                     await update.message.reply_text(f"❌ Failed to create post on server. Status: {resp.status}, Error: {error_text}")

        # Cleanup temp files
        if os.path.exists(image_path): os.remove(image_path)
        if os.path.exists(payment_path): os.remove(payment_path)

    except Exception as e:
        logging.error(f"Error submitting post: {e}")
        await update.message.reply_text("❌ Failed to submit post.")

    return ConversationHandler.END

async def cancel(update: Update, context: ContextTypes.DEFAULT_TYPE):
    await update.message.reply_text("Operation cancelled.")
    return ConversationHandler.END

async def admin_action(update: Update, context: ContextTypes.DEFAULT_TYPE):
    query = update.callback_query
    await query.answer()
    
    data = query.data
    action, post_id = data.split("_")
    post_id = int(post_id)
    
    async with aiohttp.ClientSession() as session:
        headers = {"X-Bot-Secret": os.getenv("BOT_SECRET", "supersecretbotkey")}
        # Actually Admin routes require initData usually, but we are the Bot.
        # We should add a "Bot Admin" endpoint or reuse the header idea.
        # But wait, the admin endpoints in `admin.py` require initData.
        # I cannot easily spoof initData.
        # I will use a separate mechanism or just assume the Bot can call a "service" endpoint.
        # Let's just use the `crud` directly? No, separate process.
        # I will update `admin.py` to allow X-Bot-Secret too.
        
        # Helper to get post details for notification
        async def get_post_details(pid):
            async with session.get(f"{BACKEND_URL}/posts/{pid}") as r:
                if r.status == 200: return await r.json()
            return None

        post_details = await get_post_details(post_id)
        owner_id = post_details.get('telegram_id') if post_details else None

        if action == "approve":
            url = f"{BACKEND_URL}/admin/posts/{post_id}/approve"
            async with session.post(url, headers=headers) as resp:
                if resp.status == 200:
                    await query.edit_message_caption(caption=f"{query.message.caption}\n\n✅ APPROVED")
                    if owner_id:
                        try:
                            await context.bot.send_message(chat_id=owner_id, text=f"✅ Your post '{post_details['title']}' has been APPROVED and is now live in the store!")
                        except Exception as e:
                            logging.error(f"Failed to notify user {owner_id}: {e}")

        elif action == "reject":
             url = f"{BACKEND_URL}/admin/posts/{post_id}/reject?reason=AdminRejected"
             async with session.post(url, headers=headers) as resp:
                if resp.status == 200:
                     await query.edit_message_caption(caption=f"{query.message.caption}\n\n❌ REJECTED")
                     if owner_id:
                        try:
                            await context.bot.send_message(chat_id=owner_id, text=f"❌ Your post '{post_details['title']}' has been REJECTED by the admin.")
                        except Exception as e:
                            logging.error(f"Failed to notify user {owner_id}: {e}")

def main():
    import sys
    import asyncio
    
    # Fix for aiodns/aiohttp on Windows
    if sys.platform == 'win32':
        asyncio.set_event_loop_policy(asyncio.WindowsSelectorEventLoopPolicy())

    # Debug Secret Loading
    secret = os.getenv("BOT_SECRET", "NOT_SET")
    logging.info(f"DEBUG: Loaded BOT_SECRET prefix: {secret[:4]}...")

    application = Application.builder().token(BOT_TOKEN).build()

    conv_handler = ConversationHandler(
        entry_points=[CommandHandler('sell', sell)],
        states={
            CATEGORY: [CallbackQueryHandler(category_callback)],
            TITLE: [MessageHandler(filters.TEXT & ~filters.COMMAND, title)],
            PRICE: [MessageHandler(filters.TEXT & ~filters.COMMAND, price)],
            DESCRIPTION: [MessageHandler(filters.TEXT & ~filters.COMMAND, description)],
            IMAGES: [MessageHandler(filters.PHOTO | filters.Document.IMAGE, images)],
            USERNAME: [MessageHandler(filters.TEXT & ~filters.COMMAND, username_state), CommandHandler('skip', username_state)],
            PHONE: [MessageHandler(filters.TEXT & ~filters.COMMAND, phone_state)],
            PAYMENT: [MessageHandler(filters.PHOTO | filters.Document.IMAGE, payment)],
        },
        fallbacks=[CommandHandler('cancel', cancel)],
    )

    application.add_handler(CommandHandler("start", start))
    
    # Handle "Sell Item" button text to trigger /sell
    application.add_handler(MessageHandler(filters.Regex("^➕ Sell Item$"), sell))
    
    application.add_handler(conv_handler)
    application.add_handler(CallbackQueryHandler(admin_action, pattern="^(approve|reject)_"))

    print("Bot is polling...")
    application.run_polling()

if __name__ == "__main__":
    main()
