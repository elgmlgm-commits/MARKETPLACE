import os
import logging
import aiohttp
from telegram import Update, InlineKeyboardButton, InlineKeyboardMarkup, ReplyKeyboardMarkup, ReplyKeyboardRemove, KeyboardButton, WebAppInfo
from telegram.ext import Application, CommandHandler, MessageHandler, filters, ContextTypes, ConversationHandler, CallbackQueryHandler
from dotenv import load_dotenv

load_dotenv("../.env")

# Logging
logging.basicConfig(
    format='%(asctime)s - %(name)s - %(levelname)s - %(message)s',
    level=logging.INFO
)

BOT_TOKEN = os.getenv("BOT_TOKEN")
BACKEND_URL = os.getenv("BACKEND_URL", "https://marketplace-90bl.onrender.com")
ADMIN_IDS = [int(x.strip()) for x in os.getenv("ADMIN_IDS", "").split(",") if x.strip()]
CHANNEL_ID = os.getenv("CHANNEL_ID")

# States
CATEGORY, TITLE, PRICE, PRICE_TYPE, DESCRIPTION, IMAGES, USERNAME, PHONE, PAYMENT, MANAGE_LISTINGS = range(10)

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
        


    # 2. Set Persistent Keyboard (Input Area)
    # Buy button -> Opens main store
    # Sell button -> Opens create post page
    kb_buttons = []

    if web_app_url.startswith("https"):
        kb_buttons.append([
            KeyboardButton("🛍️ Buy", web_app=WebAppInfo(url=web_app_url)),
            KeyboardButton("➕ Sell", web_app=WebAppInfo(url=f"{web_app_url}/create"))
        ])
    else:
        # Localhost: Cannot use WebApp button in Keyboard. Use Inline instead in the message.
        kb_buttons.append([KeyboardButton("➕ Sell")])

    reply_cw = ReplyKeyboardMarkup(kb_buttons, resize_keyboard=True, is_persistent=True)
    
    # Send Welcome Message with Banner
    banner_path = os.path.join(os.path.dirname(__file__), "banner.png")
    
    caption = (
        f"Hello {user.first_name}!\n\n"
        "<b>Welcome to Shoptera!</b> 🚀\n"
        "Buy and Sell items easily right here.\n\n"
        "👇 <b>Choose an option below:</b>"
    )

    # Auto-update old listings if user now has a username
    if user.username:
        try:
            async with aiohttp.ClientSession() as session:
                await session.post(
                    f"{BACKEND_URL}/users/update-username",
                    params={"telegram_id": user.id, "username": user.username},
                    headers={"X-Bot-Secret": os.getenv("BOT_SECRET", "supersecretbotkey")}
                )
        except Exception as e:
            logging.warning(f"Failed to update username: {e}")

    if os.path.exists(banner_path):
        with open(banner_path, 'rb') as f:
            await update.message.reply_photo(
                photo=f,
                caption=caption,
                parse_mode="HTML",
                reply_markup=reply_cw
            )
    else:
        # Fallback if banner missing
        await update.message.reply_text(
            caption,
            parse_mode="HTML",
            reply_markup=reply_cw
        )

async def sell(update: Update, context: ContextTypes.DEFAULT_TYPE):
    """Start selling flow"""
    # Fetch categories from API (try grouped first, fallback to flat)
    async with aiohttp.ClientSession() as session:
        try:
            async with session.get(f"{BACKEND_URL}/posts/categories/grouped") as resp:
                if resp.status == 200:
                    grouped = await resp.json()
                    # Build flat map for validation + store grouped for display
                    cat_map = {}
                    for g in grouped:
                        if g.get('children'):
                            for child in g['children']:
                                cat_map[child['name']] = child['id']
                        else:
                            cat_map[g['name']] = g['id']
                    context.user_data['categories'] = cat_map
                    context.user_data['grouped_categories'] = grouped
                else:
                    raise Exception("grouped endpoint failed")
        except Exception:
            # Fallback to flat categories
            async with session.get(f"{BACKEND_URL}/posts/categories") as resp:
                if resp.status == 200:
                    categories = await resp.json()
                    context.user_data['categories'] = {c['name']: c['id'] for c in categories}
                    context.user_data['grouped_categories'] = None
                else:
                    await update.message.reply_text("Error fetching categories. Please try again later.")
                    return ConversationHandler.END

    if not context.user_data.get('categories'):
        await update.message.reply_text("No categories available. Contact admin.")
        return ConversationHandler.END

    # Ask User: Add New or Manage
    keyboard = [
        [InlineKeyboardButton("➕ Add New Item (Web)", web_app=WebAppInfo(url=f"{os.getenv('FRONTEND_URL')}/create"))],
        [InlineKeyboardButton("📂 My Listings (Web)", web_app=WebAppInfo(url=f"{os.getenv('FRONTEND_URL')}/mine"))]
    ]
    reply_markup = InlineKeyboardMarkup(keyboard)
    await update.message.reply_text("What would you like to do?", reply_markup=reply_markup)
    return CATEGORY # Re-using CATEGORY state as entry point for decision

async def category_callback(update: Update, context: ContextTypes.DEFAULT_TYPE):
    query = update.callback_query
    await query.answer()
    
    data = query.data
    
    # Handle Initial Decision
    if data == "ACTION_ADD":
        # Show Categories (grouped if available)
        grouped = context.user_data.get('grouped_categories')
        if grouped:
            keyboard = []
            for g in grouped:
                if g.get('children') and len(g['children']) > 0:
                    # Parent with children - show as header then subcategories
                    emoji = g.get('emoji', '')
                    keyboard.append([InlineKeyboardButton(f"── {emoji} {g['name']} ──", callback_data=f"CAT_GROUP_{g['id']}")])
                    row = []
                    for child in g['children']:
                        row.append(InlineKeyboardButton(child['name'], callback_data=child['name']))
                        if len(row) == 2:
                            keyboard.append(row)
                            row = []
                    if row:
                        keyboard.append(row)
                else:
                    emoji = g.get('emoji', '')
                    keyboard.append([InlineKeyboardButton(f"{emoji} {g['name']}", callback_data=g['name'])])
        else:
            keyboard = [[InlineKeyboardButton(name, callback_data=name)] for name in context.user_data['categories'].keys()]
        reply_markup = InlineKeyboardMarkup(keyboard)
        await query.edit_message_text("Select a category:", reply_markup=reply_markup)
        return CATEGORY
        
    elif data == "ACTION_MANAGE":
        # Fetch User Listings
        telegram_id = update.effective_user.id
        async with aiohttp.ClientSession() as session:
            async with session.get(f"{BACKEND_URL}/posts/user/{telegram_id}") as resp:
                if resp.status == 200:
                    posts = await resp.json()
                    if not posts:
                         await query.edit_message_text("You have no listings.")
                         return ConversationHandler.END
                    
                    # Store posts for later
                    context.user_data['my_posts'] = {str(p['id']): p for p in posts}
                    
                    # Show Listings
                    keyboard = []
                    for p in posts:
                        status_icon = "🟢" if p['status'] == 'APPROVED' else "🔴"
                        keyboard.append([InlineKeyboardButton(f"{status_icon} {p['title']} - {p['price']} ETB", callback_data=f"MANAGE_{p['id']}")])
                    
                    reply_markup = InlineKeyboardMarkup(keyboard)
                    await query.edit_message_text("📂 Your Listings:", reply_markup=reply_markup)
                    return MANAGE_LISTINGS
                else:
                    await query.edit_message_text("Error fetching listings.")
                    return ConversationHandler.END

    # Ignore group header clicks
    if data.startswith("CAT_GROUP_"):
        await query.answer()
        return CATEGORY

    # Handle Category Selection (if not ACTION_*)
    category_name = data
    if category_name in context.user_data.get('categories', {}):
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

        # Ask about price type
        keyboard = [
            [InlineKeyboardButton("Fixed Price", callback_data="PRICE_FIXED")],
            [InlineKeyboardButton("Negotiable", callback_data="PRICE_NEGOTIABLE")]
        ]
        reply_markup = InlineKeyboardMarkup(keyboard)
        await update.message.reply_text(
            "Is this price negotiable?",
            reply_markup=reply_markup
        )
        return PRICE_TYPE
    except ValueError:
        await update.message.reply_text("Invalid price. Please enter a number.")
        return PRICE

async def price_type(update: Update, context: ContextTypes.DEFAULT_TYPE):
    query = update.callback_query
    await query.answer()

    # Store the choice
    if query.data == "PRICE_NEGOTIABLE":
        context.user_data['is_negotiable'] = True
        await query.edit_message_text("Price set as: Negotiable ✅")
    else:
        context.user_data['is_negotiable'] = False
        await query.edit_message_text("Price set as: Fixed Price ✅")

    await query.message.reply_text("Enter Description:")
    return DESCRIPTION

async def description(update: Update, context: ContextTypes.DEFAULT_TYPE):
    context.user_data['description'] = update.message.text
    context.user_data['images'] = []
    
    reply_markup = ReplyKeyboardMarkup([["✅ Done"]], resize_keyboard=True, one_time_keyboard=True)
    await update.message.reply_text(
        "Upload images of the item (at least 1 image, up to 10 images).\n\n💡 <b>Tip:</b> You can select multiple images at once from your gallery!",
        reply_markup=reply_markup,
        parse_mode="HTML"
    )
    return IMAGES

async def images(update: Update, context: ContextTypes.DEFAULT_TYPE):
    try:
        reply_markup = ReplyKeyboardMarkup([["✅ Done"]], resize_keyboard=True, one_time_keyboard=True)

        # Check if photo (compressed) or document (uncompressed image)
        if update.message.photo:
            file_id = update.message.photo[-1].file_id
        elif update.message.document:
            file_id = update.message.document.file_id
        else:
            await update.message.reply_text("Please send an image or press '✅ Done'.", reply_markup=reply_markup)
            return IMAGES

        # Store ID in list
        if 'images' not in context.user_data:
            context.user_data['images'] = []
            
        context.user_data['images'].append(file_id)
        
        count = len(context.user_data['images'])

        if count >= 10:
            # Keep persistent keyboard visible
            web_app_url = os.getenv("FRONTEND_URL", "http://localhost:5173")
            kb_buttons = []
            if web_app_url.startswith("https"):
                kb_buttons.append([
                    KeyboardButton("🛍️ Buy", web_app=WebAppInfo(url=web_app_url)),
                    KeyboardButton("➕ Sell", web_app=WebAppInfo(url=f"{web_app_url}/create"))
                ])
            persistent_kb = ReplyKeyboardMarkup(kb_buttons, resize_keyboard=True, is_persistent=True) if kb_buttons else None
            await update.message.reply_text(
                f"✅ {count}/10 Images received. Maximum reached.\nEnter Telegram Username (start with @) or send /skip:",
                reply_markup=persistent_kb
            )
            return USERNAME
        else:
            await update.message.reply_text(f"📸 Image {count}/10 received.\nSend another or press '✅ Done'.", reply_markup=reply_markup)
            return IMAGES

    except Exception as e:
        logging.error(f"Error handling image: {e}")
        await update.message.reply_text(f"❌ Error processing image: {e}")
        return ConversationHandler.END

async def images_done(update: Update, context: ContextTypes.DEFAULT_TYPE):
    image_count = len(context.user_data.get('images', []))

    if image_count < 1:
        reply_markup = ReplyKeyboardMarkup([["✅ Done"]], resize_keyboard=True, one_time_keyboard=True)
        await update.message.reply_text(f"⚠️ You must upload at least 1 image. Currently: {image_count}", reply_markup=reply_markup)
        return IMAGES

    # Keep persistent keyboard visible
    web_app_url = os.getenv("FRONTEND_URL", "http://localhost:5173")
    kb_buttons = []
    if web_app_url.startswith("https"):
        kb_buttons.append([
            KeyboardButton("🛍️ Buy", web_app=WebAppInfo(url=web_app_url)),
            KeyboardButton("➕ Sell", web_app=WebAppInfo(url=f"{web_app_url}/create"))
        ])
    persistent_kb = ReplyKeyboardMarkup(kb_buttons, resize_keyboard=True, is_persistent=True) if kb_buttons else None
    await update.message.reply_text(
        f"✅ {image_count} images saved.\nEnter Telegram Username (start with @) or send /skip:",
        reply_markup=persistent_kb
    )
    return USERNAME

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

async def manage_listings_callback(update: Update, context: ContextTypes.DEFAULT_TYPE):
    query = update.callback_query
    await query.answer()
    
    data = query.data
    
    # Handle Back
    if data == "BACK_TO_LIST":
        # .. re-render list .. (Simplified: just loop back to fetching or store in context)
        # Re-fetching is safer
        telegram_id = update.effective_user.id
        async with aiohttp.ClientSession() as session:
             async with session.get(f"{BACKEND_URL}/posts/user/{telegram_id}") as resp:
                posts = await resp.json()
                keyboard = []
                for p in posts:
                    status_icon = "🟢" if p['status'] == 'APPROVED' else "🔴"
                    keyboard.append([InlineKeyboardButton(f"{status_icon} {p['title']} - {p['price']} ETB", callback_data=f"MANAGE_{p['id']}")])
                reply_markup = InlineKeyboardMarkup(keyboard)
                await query.edit_message_text("📂 Your Listings:", reply_markup=reply_markup)
                return MANAGE_LISTINGS

    if data.startswith("MANAGE_"):
        post_id = data.split("_")[1]
        post = context.user_data.get('my_posts', {}).get(post_id)
        
        if not post:
            await query.edit_message_text("Item not found or session expired.")
            return ConversationHandler.END
            
        # Show Actions
        status_text = f"Status: {post['status']}"
        if post['status'] == 'APPROVED':
             status_text += " (Active)"
        else:
             status_text += " (Not Active)"
             
        keyboard = [
            [InlineKeyboardButton("🔄 Reactivate / Bump", callback_data=f"REACTIVATE_{post_id}")],
            [InlineKeyboardButton("✏️ Edit (Web)", web_app=WebAppInfo(url=f"{os.getenv('FRONTEND_URL')}/edit/{post_id}"))],
            [InlineKeyboardButton("📁 Archive (Hide)", callback_data=f"ARCHIVE_{post_id}")],
            [InlineKeyboardButton("❌ Delete Permanently", callback_data=f"DELETE_{post_id}")],
            [InlineKeyboardButton("🔙 Back", callback_data="BACK_TO_LIST")]
        ]
        reply_markup = InlineKeyboardMarkup(keyboard)
        await query.edit_message_text(f"<b>{post['title']}</b>\n{status_text}\nPrice: {post['price']} ETB", reply_markup=reply_markup, parse_mode='HTML')
        return MANAGE_LISTINGS
        
    if data.startswith("REACTIVATE_"):
        post_id = data.split("_")[1]
        
        # Call Backend
        async with aiohttp.ClientSession() as session:
             async with session.post(
                 f"{BACKEND_URL}/posts/{post_id}/reactivate",
                 headers={"X-Bot-Secret": os.getenv("BOT_SECRET", "supersecretbotkey")}
             ) as resp:
                 if resp.status == 200:
                     await query.edit_message_text("✅ Listing Reactivated and Bumped to Top!")
                 else:
                     await query.edit_message_text("❌ Failed to reactivate.")
        return ConversationHandler.END

    if data.startswith("ARCHIVE_"):
        post_id = data.split("_")[1]
        async with aiohttp.ClientSession() as session:
             async with session.post(
                 f"{BACKEND_URL}/posts/{post_id}/deactivate",
                 headers={"X-Bot-Secret": os.getenv("BOT_SECRET", "supersecretbotkey")}
             ) as resp:
                 if resp.status == 200:
                     await query.edit_message_text("✅ Listing Archived (Hidden).")
                 else:
                     await query.edit_message_text("❌ Failed to archive.")
        return ConversationHandler.END

    if data.startswith("DELETE_"):
        post_id = data.split("_")[1]
        async with aiohttp.ClientSession() as session:
             async with session.delete(
                 f"{BACKEND_URL}/posts/{post_id}/bot_delete",
                 headers={"X-Bot-Secret": os.getenv("BOT_SECRET", "supersecretbotkey")}
             ) as resp:
                 if resp.status == 200:
                     await query.edit_message_text("✅ Listing Deleted Permanently.")
                 else:
                     await query.edit_message_text("❌ Failed to delete.")
        return ConversationHandler.END

async def phone_state(update: Update, context: ContextTypes.DEFAULT_TYPE):
    phone = update.message.text
    if not phone or len(phone) < 9:
         await update.message.reply_text("Please enter a valid phone number (e.g. 0911223344):")
         return PHONE

    context.user_data['phone'] = phone

    # Check if payment is required for this user
    payment_needed = True
    try:
        telegram_id = update.effective_user.id
        async with aiohttp.ClientSession(timeout=aiohttp.ClientTimeout(total=10)) as session:
            async with session.get(
                f"{BACKEND_URL}/users/payment-required",
                params={"telegram_id": telegram_id},
                headers={"X-Bot-Secret": os.getenv("BOT_SECRET", "supersecretbotkey")}
            ) as resp:
                if resp.status == 200:
                    data = await resp.json()
                    payment_needed = data.get("required", True)
    except Exception as e:
        logging.warning(f"Payment check failed, defaulting to required: {e}")

    if not payment_needed:
        # Skip payment, submit directly
        context.user_data['payment_screenshot_id'] = None
        return await _submit_post(update, context)

    await update.message.reply_text(
        "Almost done! Please pay 100 ETB to Account: 1000123456789 (CBE).\n"
        "Then upload the payment screenshot."
    )
    return PAYMENT

async def payment(update: Update, context: ContextTypes.DEFAULT_TYPE):
    # Check if photo or document
    if update.message.photo:
        file_id = update.message.photo[-1].file_id
    elif update.message.document:
        file_id = update.message.document.file_id
    else:
        await update.message.reply_text("Please send an image.")
        return PAYMENT

    context.user_data['payment_screenshot_id'] = file_id
    return await _submit_post(update, context)


async def _submit_post(update: Update, context: ContextTypes.DEFAULT_TYPE):
    """Shared post submission logic used by both payment and skip-payment flows."""
    await update.message.reply_text("Submitting your post...")

    try:
        image_ids = context.user_data.get('images', [])
        if not image_ids and context.user_data.get('image_path'):
            image_ids = [context.user_data.get('image_path')]

        product_image_urls = [f"/proxy/image/{img_id}" for img_id in image_ids]

        telegram_id = update.effective_user.id
        username = update.effective_user.username

        post_data_json = {
            "title": context.user_data['title'],
            "price": context.user_data['price'],
            "is_negotiable": context.user_data.get('is_negotiable', False),
            "description": context.user_data['description'],
            "images": product_image_urls,
            "contact_info": context.user_data['contact_info'],
            "phone": context.user_data.get('phone'),
            "category_id": context.user_data['category_id']
        }

        async with aiohttp.ClientSession(timeout=aiohttp.ClientTimeout(total=30)) as session:
             async with session.post(
                 f"{BACKEND_URL}/posts/bot_create",
                 json=post_data_json,
                 params={"telegram_id": telegram_id, "username": username or ""},
                 headers={"X-Bot-Secret": os.getenv("BOT_SECRET", "supersecretbotkey")}
             ) as resp:
                 if resp.status == 200:
                     post_resp = await resp.json()
                     post_id = post_resp['id']

                     # Notify Admins with full screen image gallery
                     for admin_id in ADMIN_IDS:
                         price_type = "Negotiable 💬" if context.user_data.get('is_negotiable', False) else "Fixed"
                         caption = (
                             f"🆕 <b>New Submission #{post_id}</b>\n\n"
                             f"📦 <b>{context.user_data['title']}</b>\n"
                             f"💰 {context.user_data['price']} ETB ({price_type})\n"
                             f"👤 @{username}\n"
                             f"📱 {context.user_data.get('phone', 'N/A')}\n\n"
                             f"📝 {context.user_data['description'][:100]}{'...' if len(context.user_data['description']) > 100 else ''}\n\n"
                             "<i>Review this listing:</i>"
                         )
                         keyboard = [
                             [
                                 InlineKeyboardButton("✅ Approve", callback_data=f"approve_{post_id}"),
                                 InlineKeyboardButton("❌ Reject", callback_data=f"reject_{post_id}")
                             ],
                             [InlineKeyboardButton("🔍 View Full Details", web_app=WebAppInfo(url=f"{os.getenv('FRONTEND_URL')}/product/{post_id}"))]
                         ]

                         try:
                             product_images = context.user_data.get('images', [])

                             if product_images:
                                 # Send all images as media group (album) for full screen viewing
                                 from telegram import InputMediaPhoto
                                 media_group = []

                                 for idx, img_id in enumerate(product_images[:10]):  # Max 10 images
                                     if idx == 0:
                                         # First image gets the caption
                                         media_group.append(InputMediaPhoto(media=img_id, caption=caption, parse_mode="HTML"))
                                     else:
                                         media_group.append(InputMediaPhoto(media=img_id))

                                 # Send album
                                 await context.bot.send_media_group(
                                     chat_id=admin_id,
                                     media=media_group
                                 )

                                 # Send approval buttons in separate message
                                 await context.bot.send_message(
                                     chat_id=admin_id,
                                     text=f"⬆️ Review Listing #{post_id}",
                                     reply_markup=InlineKeyboardMarkup(keyboard)
                                 )
                             else:
                                  await context.bot.send_message(
                                      chat_id=admin_id,
                                      text=caption,
                                      parse_mode="HTML",
                                      reply_markup=InlineKeyboardMarkup(keyboard)
                                  )

                             # Send Payment Screenshot if available
                             payment_id = context.user_data.get('payment_screenshot_id')
                             if payment_id:
                                 await context.bot.send_photo(
                                     chat_id=admin_id,
                                     photo=payment_id,
                                     caption=f"🧾 Payment Proof for #{post_id}",
                                     parse_mode="HTML"
                                 )
                         except Exception as e:
                             logging.error(f"Failed to send admin notification: {e}")

                     post_status = post_resp.get('status', 'PENDING')
                     if post_status == 'APPROVED':
                         await update.message.reply_text("✅ Post published successfully! Your listing is now live.\nUse /start to go back.")
                     else:
                         await update.message.reply_text("✅ Post submitted successfully! Waiting for admin approval.\nUse /start to go back.")
                 else:
                     error_text = await resp.text()
                     logging.error(f"Backend Error: {resp.status} - {error_text}")
                     await update.message.reply_text(f"❌ Failed to create post on server. Status: {resp.status}, Error: {error_text}")

    except Exception as e:
        logging.error(f"Error submitting post: {e}")
        await update.message.reply_text("❌ Failed to submit post.")

    return ConversationHandler.END

async def cancel(update: Update, context: ContextTypes.DEFAULT_TYPE):
    await update.message.reply_text("Operation cancelled.")
    return ConversationHandler.END

async def admin_action(update: Update, context: ContextTypes.DEFAULT_TYPE):
    query = update.callback_query

    try:
        await query.answer()
    except Exception as e:
        logging.error(f"Failed to answer callback query: {e}")

    data = query.data
    logging.info(f"Admin action received: {data}")

    try:
        action, post_id = data.split("_", 1)
        post_id = int(post_id)
    except ValueError as e:
        logging.error(f"Invalid callback data format: {data}")
        return
    
    try:
        async with aiohttp.ClientSession() as session:
            headers = {"X-Bot-Secret": os.getenv("BOT_SECRET", "supersecretbotkey")}
            logging.info(f"Using BACKEND_URL: {BACKEND_URL}")

            # Helper to get post details for notification
            async def get_post_details(pid):
                try:
                    async with session.get(f"{BACKEND_URL}/posts/{pid}") as r:
                        if r.status == 200:
                            return await r.json()
                        logging.error(f"Failed to get post {pid}: {r.status}")
                except Exception as e:
                    logging.error(f"Error getting post details: {e}")
                return None

            post_details = await get_post_details(post_id)
            # owner telegram_id is nested inside seller object
            owner_id = post_details.get('seller', {}).get('telegram_id') if post_details else None
            logging.info(f"Post details fetched, owner_id: {owner_id}")

            # Helper to edit the message (handles both photo captions and text messages)
            async def update_msg(suffix):
                try:
                    if query.message.caption is not None:
                        await query.edit_message_caption(caption=f"{query.message.caption}\n\n{suffix}")
                    else:
                        await query.edit_message_text(text=f"{query.message.text}\n\n{suffix}")
                except Exception as edit_err:
                    logging.error(f"Failed to edit message: {edit_err}")

            if action == "approve":
                url = f"{BACKEND_URL}/admin/posts/{post_id}/approve"
                logging.info(f"Calling approve URL: {url}")
                async with session.post(url, headers=headers, timeout=aiohttp.ClientTimeout(total=30)) as resp:
                    if resp.status == 200:
                        await update_msg("✅ APPROVED")
                        if owner_id:
                            try:
                                await context.bot.send_message(chat_id=owner_id, text=f"✅ Your post '{post_details['title']}' has been APPROVED and is now live in the store!")
                            except Exception as e:
                                logging.error(f"Failed to notify user {owner_id}: {e}")
                    else:
                        err_text = await resp.text()
                        logging.error(f"Approval Failed {resp.status}: {err_text}")
                        await update_msg(f"❌ APPROVAL FAILED: {err_text[:100]}")

            elif action == "reject":
                url = f"{BACKEND_URL}/admin/posts/{post_id}/reject?reason=AdminRejected"
                logging.info(f"Calling reject URL: {url}")
                async with session.post(url, headers=headers, timeout=aiohttp.ClientTimeout(total=30)) as resp:
                    if resp.status == 200:
                        await update_msg("❌ REJECTED")
                        if owner_id:
                            try:
                                await context.bot.send_message(chat_id=owner_id, text=f"❌ Your post '{post_details['title']}' has been REJECTED by the admin.")
                            except Exception as e:
                                logging.error(f"Failed to notify user {owner_id}: {e}")
                    else:
                        err_text = await resp.text()
                        logging.error(f"Rejection Failed {resp.status}: {err_text}")
                        await update_msg(f"❌ REJECTION FAILED: {err_text[:100]}")

    except Exception as e:
        logging.error(f"Admin action error: {e}")
        try:
            if query.message.caption is not None:
                await query.edit_message_caption(caption=f"{query.message.caption}\n\n❌ ERROR: {str(e)[:50]}")
            else:
                await query.edit_message_text(text=f"{query.message.text}\n\n❌ ERROR: {str(e)[:50]}")
        except:
            pass

async def favorite_action(update: Update, context: ContextTypes.DEFAULT_TYPE):
    """Handle favorite button clicks from listing notifications."""
    query = update.callback_query
    try:
        await query.answer()
    except Exception:
        pass

    data = query.data  # e.g. "fav_123"
    try:
        _, post_id_str = data.split("_", 1)
        post_id = int(post_id_str)
    except ValueError:
        return

    import time

    telegram_id = query.from_user.id

    try:
        async with aiohttp.ClientSession(timeout=aiohttp.ClientTimeout(total=15)) as session:
            async with session.post(
                f"{BACKEND_URL}/posts/{post_id}/bot_favorite",
                params={"telegram_id": telegram_id},
                headers={"X-Bot-Secret": os.getenv("BOT_SECRET", "supersecretbotkey")}
            ) as resp:
                if resp.status == 200:
                    result = await resp.json()
                    web_app_url = os.getenv("FRONTEND_URL", "http://localhost:5173")
                    if result.get("favorited"):
                        await query.answer("❤️ Added to your favorites!", show_alert=True)
                        # Update button to red heart + add View Favorites button
                        try:
                            current_kb = query.message.reply_markup.inline_keyboard
                            new_kb = []
                            for row in current_kb:
                                new_row = []
                                for btn in row:
                                    if btn.callback_data and btn.callback_data.startswith("fav_"):
                                        new_row.append(InlineKeyboardButton("❤️ In Favorites", callback_data=btn.callback_data))
                                    else:
                                        new_row.append(btn)
                                new_kb.append(new_row)
                            # Add "View Favorites" button that opens mini app
                            if web_app_url.startswith("https"):
                                new_kb.append([InlineKeyboardButton("📱 View Favorites", web_app=WebAppInfo(url=f"{web_app_url}/favorites?t={int(time.time())}"))])
                            await query.edit_message_reply_markup(reply_markup=InlineKeyboardMarkup(new_kb))
                        except Exception:
                            pass
                    else:
                        await query.answer("Removed from favorites.", show_alert=True)
                        # Update button back to white heart, remove View Favorites button
                        try:
                            current_kb = query.message.reply_markup.inline_keyboard
                            new_kb = []
                            for row in current_kb:
                                new_row = []
                                for btn in row:
                                    if btn.callback_data and btn.callback_data.startswith("fav_"):
                                        new_row.append(InlineKeyboardButton("🤍 Add to Favorites", callback_data=btn.callback_data))
                                    elif btn.web_app and "/favorites" in btn.web_app.url:
                                        continue  # Remove the View Favorites button
                                    else:
                                        new_row.append(btn)
                                if new_row:
                                    new_kb.append(new_row)
                            await query.edit_message_reply_markup(reply_markup=InlineKeyboardMarkup(new_kb))
                        except Exception:
                            pass
                elif resp.status == 404:
                    await query.answer("User not found. Send /start first.", show_alert=True)
                else:
                    await query.answer("Failed to update favorite.", show_alert=True)
    except Exception as e:
        logging.error(f"Favorite action error: {e}")
        await query.answer("Something went wrong.", show_alert=True)

async def error_handler(update: object, context: ContextTypes.DEFAULT_TYPE) -> None:
    """Log errors caused by updates."""
    logging.error(f"Exception while handling an update: {context.error}")
    if update and hasattr(update, 'callback_query') and update.callback_query:
        try:
            await update.callback_query.answer("An error occurred. Please try again.")
        except:
            pass

def clear_webhook_sync():
    """Clear any existing webhook and pending updates before starting polling (sync version)"""
    import urllib.request
    import json
    import time

    # Wait longer to let any previous instance shut down completely
    logging.info("Waiting 15 seconds for previous instance to shut down...")
    time.sleep(15)

    # Delete webhook and drop pending updates
    api_url = f"https://api.telegram.org/bot{BOT_TOKEN}/deleteWebhook?drop_pending_updates=true"
    try:
        with urllib.request.urlopen(api_url, timeout=10) as response:
            result = json.loads(response.read().decode())
            logging.info(f"Webhook cleared: {result}")
    except Exception as e:
        logging.error(f"Failed to clear webhook: {e}")

    # Also call getUpdates with a short timeout to "claim" the polling
    # This helps terminate any other polling instances
    logging.info("Claiming polling with getUpdates...")
    try:
        claim_url = f"https://api.telegram.org/bot{BOT_TOKEN}/getUpdates?timeout=1&offset=-1"
        with urllib.request.urlopen(claim_url, timeout=10) as response:
            result = json.loads(response.read().decode())
            logging.info(f"Claimed polling: {result.get('ok')}")
    except Exception as e:
        logging.warning(f"Claim polling warning (expected if conflict): {e}")

    # Wait a bit more after claiming
    time.sleep(2)

def main():
    import sys
    import asyncio

    # Fix for aiodns/aiohttp on Windows
    if sys.platform == 'win32':
        asyncio.set_event_loop_policy(asyncio.WindowsSelectorEventLoopPolicy())

    # Clear webhook and pending updates BEFORE building the application
    logging.info("Clearing webhook and pending updates...")
    clear_webhook_sync()

    # Debug Secret Loading
    secret = os.getenv("BOT_SECRET", "NOT_SET")
    logging.info(f"DEBUG: Loaded BOT_SECRET prefix: {secret[:4]}...")
    logging.info(f"DEBUG: BACKEND_URL is: {BACKEND_URL}")

    application = Application.builder().token(BOT_TOKEN).build()

    conv_handler = ConversationHandler(
        entry_points=[
            CommandHandler('sell', sell),
            MessageHandler(filters.Regex("^➕ Sell$"), sell)
        ],
        states={
            CATEGORY: [CallbackQueryHandler(category_callback)],
            TITLE: [MessageHandler(filters.TEXT & ~filters.COMMAND, title)],
            PRICE: [MessageHandler(filters.TEXT & ~filters.COMMAND, price)],
            PRICE_TYPE: [CallbackQueryHandler(price_type)],
            DESCRIPTION: [MessageHandler(filters.TEXT & ~filters.COMMAND, description)],
            IMAGES: [
                MessageHandler(filters.Regex("^✅ Done$"), images_done),
                MessageHandler(filters.PHOTO | filters.Document.IMAGE, images),
                CommandHandler('done', images_done)
            ],
            MANAGE_LISTINGS: [CallbackQueryHandler(manage_listings_callback)],
            USERNAME: [MessageHandler(filters.TEXT & ~filters.COMMAND, username_state), CommandHandler('skip', username_state)],
            PHONE: [MessageHandler(filters.TEXT & ~filters.COMMAND, phone_state)],
            PAYMENT: [MessageHandler(filters.PHOTO | filters.Document.IMAGE, payment)],
        },
        fallbacks=[
            CommandHandler('cancel', cancel),
            MessageHandler(filters.Regex("^➕ Sell$"), sell)
        ],
    )

    application.add_handler(CommandHandler("start", start))

    application.add_handler(conv_handler)
    application.add_handler(CallbackQueryHandler(admin_action, pattern="^(approve|reject)_"))
    application.add_handler(CallbackQueryHandler(favorite_action, pattern="^fav_"))

    # Add error handler
    application.add_error_handler(error_handler)

    print("Bot is polling...")
    application.run_polling(drop_pending_updates=True, allowed_updates=Update.ALL_TYPES)

if __name__ == "__main__":
    main()
