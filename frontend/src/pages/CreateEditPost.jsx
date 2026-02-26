import React, { useState, useEffect, useRef } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import api, { API_URL } from '../lib/api';
import { ArrowLeft, Upload, X, Loader2, ChevronDown } from 'lucide-react';

const CreateEditPost = () => {
    const { id } = useParams();
    const navigate = useNavigate();
    const isEdit = !!id;

    const [loading, setLoading] = useState(false);
    const [submitting, setSubmitting] = useState(false);
    const [categories, setCategories] = useState([]);

    // Form State
    const [title, setTitle] = useState("");
    const [price, setPrice] = useState("");
    const [isNegotiable, setIsNegotiable] = useState(false);
    const [condition, setCondition] = useState("");
    const [description, setDescription] = useState("");
    const [categoryId, setCategoryId] = useState("");
    const [phone, setPhone] = useState("");
    const [contactInfo, setContactInfo] = useState("");
    const [sellerName, setSellerName] = useState("");
    const [images, setImages] = useState([]); // List of strings (IDs or URLs)

    const [paymentScreenshot, setPaymentScreenshot] = useState(""); // Single string (URL)
    const [paymentRequired, setPaymentRequired] = useState(true);

    // Field validation errors
    const [fieldErrors, setFieldErrors] = useState({});

    // Refs for file inputs and form fields
    const imageInputRef = useRef(null);
    const paymentInputRef = useRef(null);
    const fieldRefs = {
        images: useRef(null),
        title: useRef(null),
        category: useRef(null),
        price: useRef(null),
        phone: useRef(null),
        payment: useRef(null),
    };

    // Detect Android for camera workaround
    const [isAndroid, setIsAndroid] = useState(false);
    const [showAndroidNote, setShowAndroidNote] = useState(false);

    // Initial Fetch
    useEffect(() => {
        // Detect Android platform
        const userAgent = navigator.userAgent.toLowerCase();
        const androidDetected = /android/.test(userAgent);
        setIsAndroid(androidDetected);

        const init = async () => {
            setLoading(true);
            try {
                // Check if payment is required
                try {
                    const payRes = await api.get('/users/payment-required');
                    setPaymentRequired(payRes.data.required);
                } catch {
                    // Default to required if check fails
                }

                // Fetch Categories (grouped)
                try {
                    const catRes = await api.get('/posts/categories/grouped');
                    setCategories(catRes.data);
                } catch {
                    const catRes = await api.get('/posts/categories');
                    setCategories(catRes.data.map(c => ({ ...c, children: [] })));
                }

                // If Edit, Fetch Post
                if (isEdit) {
                    const postRes = await api.get(`/posts/${id}`);
                    const p = postRes.data;
                    setTitle(p.title);
                    setPrice(p.price);
                    setIsNegotiable(p.is_negotiable || false);
                    setCondition(p.condition || "");
                    setDescription(p.description);
                    setCategoryId(p.category_id);
                    setPhone(p.phone || "");
                    setContactInfo(p.contact_info || "");
                    setSellerName(p.seller_name || "");

                    setImages(p.images || []);
                    if (p.payment_screenshot) {
                        setPaymentScreenshot(p.payment_screenshot);
                    }
                } else {
                    // Pre-fill user data if available from Telegram
                    const tgUser = window.Telegram?.WebApp?.initDataUnsafe?.user;
                    if (tgUser && tgUser.username) {
                        setContactInfo(`@${tgUser.username}`);
                    }
                }
            } catch (e) {
                console.error("Init failed", e);
                alert("Error loading data");
            } finally {
                setLoading(false);
            }
        };
        init();

        // Telegram WebApp Setup
        if (window.Telegram?.WebApp) {
            const tg = window.Telegram.WebApp;

            // Expand to full height
            tg.expand();

            // Enable closing confirmation
            tg.enableClosingConfirmation();

            // Set header color
            tg.setHeaderColor('#3b82f6');

            console.log("DEBUG: WebApp expanded and configured");
            console.log("DEBUG: InitData:", tg.initData);
        } else {
            console.error("DEBUG: Window.Telegram.WebApp is undefined");
        }
    }, [id, isEdit]);

    // Image compression helper - maintains quality while reducing file size
    const compressImage = (file, maxWidth = 1920, maxHeight = 1920, quality = 0.85) => {
        return new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = (e) => {
                const img = new Image();
                img.onload = () => {
                    const canvas = document.createElement('canvas');
                    let width = img.width;
                    let height = img.height;

                    // Calculate new dimensions while maintaining aspect ratio
                    if (width > maxWidth || height > maxHeight) {
                        const ratio = Math.min(maxWidth / width, maxHeight / height);
                        width *= ratio;
                        height *= ratio;
                    }

                    canvas.width = width;
                    canvas.height = height;
                    const ctx = canvas.getContext('2d');

                    // Use high-quality image smoothing
                    ctx.imageSmoothingEnabled = true;
                    ctx.imageSmoothingQuality = 'high';
                    ctx.drawImage(img, 0, 0, width, height);

                    // Convert to Blob with quality setting
                    canvas.toBlob(
                        (blob) => {
                            if (blob) {
                                // Create a new File object with the compressed image
                                const compressedFile = new File([blob], file.name, {
                                    type: 'image/jpeg',
                                    lastModified: Date.now(),
                                });
                                resolve(compressedFile);
                            } else {
                                reject(new Error('Canvas to Blob conversion failed'));
                            }
                        },
                        'image/jpeg',
                        quality
                    );
                };
                img.onerror = reject;
                img.src = e.target.result;
            };
            reader.onerror = reject;
            reader.readAsDataURL(file);
        });
    };

    const handleImageUpload = async (e) => {
        const files = Array.from(e.target.files);
        if (files.length === 0) return;

        setSubmitting(true);
        try {
            const newImages = [];
            for (const file of files) {
                // Compress image before upload
                const compressedFile = await compressImage(file);

                const formData = new FormData();
                formData.append('file', compressedFile);

                const res = await api.post('/upload/', formData, {
                    headers: { 'Content-Type': 'multipart/form-data' }
                });
                newImages.push(res.data.url);
            }
            setImages([...images, ...newImages]);
            setFieldErrors(prev => ({...prev, images: undefined}));
        } catch (error) {
            console.error("Upload failed", error);
            alert("Failed to upload images");
        } finally {
            setSubmitting(false);
        }
    };

    const removeImage = (index) => {
        setImages(images.filter((_, i) => i !== index));
    };

    const handlePaymentUpload = async (e) => {
        const file = e.target.files?.[0];
        if (!file) return;

        try {
            // Compress image before upload
            const compressedFile = await compressImage(file);

            const formData = new FormData();
            formData.append('file', compressedFile);

            const res = await api.post('/upload/', formData, {
                headers: { 'Content-Type': 'multipart/form-data' }
            });
            setPaymentScreenshot(res.data.url);
            setFieldErrors(prev => ({...prev, payment: undefined}));
        } catch (error) {
            console.error("Payment upload failed", error);
            alert("Failed to upload payment screenshot");
        }
    };

    const handleSubmit = async (e) => {
        e.preventDefault();

        // Validation - highlight missing fields
        const errors = {};
        if (images.length === 0) errors.images = "At least 1 image is required";
        if (images.length > 10) errors.images = "Maximum 10 images allowed";
        if (!title) errors.title = "Title is required";
        if (!categoryId) errors.category = "Category is required";
        if (!price) errors.price = "Price is required";
        if (!phone) {
            errors.phone = "Phone number is required";
        } else {
            const phoneRegex = /^(09|07)\d{8}$/;
            if (!phoneRegex.test(phone)) errors.phone = "Must start with 09 or 07 and be 10 digits";
        }
        if (paymentRequired && !paymentScreenshot) errors.payment = "Payment screenshot is required";

        setFieldErrors(errors);

        if (Object.keys(errors).length > 0) {
            // Scroll to first error field
            const firstErrorKey = Object.keys(errors)[0];
            fieldRefs[firstErrorKey]?.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
            return;
        }

        setSubmitting(true);
        const payload = {
            title,
            price: parseFloat(price),
            is_negotiable: isNegotiable,
            condition: condition || null,
            description,
            category_id: parseInt(categoryId),
            phone,
            contact_info: contactInfo,
            seller_name: sellerName,

            images,
            payment_screenshot: paymentScreenshot || null
        };

        try {
            if (isEdit) {
                await api.put(`/posts/${id}`, payload);
                alert("Updated successfully!");
            } else {
                await api.post('/posts/', payload);
                alert("Created successfully!");
            }
            navigate(isEdit ? `/product/${id}` : '/');
        } catch (error) {
            console.error("Save failed", error);
            let msg = "Failed to save.";
            if (error.response?.data) {
                msg += " Server: " + JSON.stringify(error.response.data);
            } else if (error.message) {
                msg += " Error: " + error.message;
            }
            if (error.message === "Network Error") {
                msg += "\n\nPossibilities:\n1. Server is down/restarting.\n2. Database schema mismatch (Try /migrate_seller_name).\n3. Weak connection.";
            }
            alert(msg);
        } finally {
            setSubmitting(false);
        }
    };

    if (loading) return <div className="flex justify-center p-10"><Loader2 className="animate-spin" /></div>;

    // Check Auth - Allow if Telegram WebApp is present (even if initData is empty initially)
    const isTelegramWebApp = window.Telegram?.WebApp;
    const isAuthMissing = !isTelegramWebApp;

    // Block only if we're not in Telegram WebApp at all
    if (isAuthMissing) {
        return (
            <div className="p-8 flex flex-col items-center justify-center text-center h-screen">
                <div className="w-16 h-16 bg-red-100 text-red-600 rounded-full flex items-center justify-center mb-4">
                    <X size={32} />
                </div>
                <h2 className="text-xl font-bold mb-2">Access Denied</h2>
                <p className="text-gray-600 mb-6">
                    This app can only be used inside Telegram.
                </p>

                <p className="text-sm text-gray-500">
                    Please close this window and open the <b>"Shoptera"</b> bot in Telegram.
                </p>
            </div>
        );
    }

    return (
        <div className="p-4 pb-24 max-w-2xl mx-auto">
            <header className="flex items-center gap-3 mb-6">
                <button onClick={() => navigate(-1)} className="p-2 rounded-full hover:bg-gray-100 dark:hover:bg-zinc-800">
                    <ArrowLeft size={24} />
                </button>
                <h1 className="text-xl font-bold">{isEdit ? "Edit Listing" : "New Listing"}</h1>
            </header>

            <form onSubmit={handleSubmit} className="space-y-4">
                {isEdit && (
                    <div className="bg-yellow-50 border border-yellow-200 text-yellow-800 p-3 rounded-lg text-sm">
                        <b>Note:</b> You can only edit the Price of an active listing. To change other details, please create a new listing.
                    </div>
                )}
                {/* Images */}
                <div ref={fieldRefs.images}>
                    <label className={`block text-sm font-medium mb-2 ${fieldErrors.images ? 'text-red-500' : ''}`}>Images (Min 1, Max 10) *</label>
                    {fieldErrors.images && <p className="text-red-500 text-xs mb-1">{fieldErrors.images}</p>}
                    {isAndroid && (
                        <div className="mb-3 border border-blue-200 dark:border-blue-800 rounded-lg overflow-hidden text-sm">
                            <button
                                type="button"
                                onClick={() => setShowAndroidNote(!showAndroidNote)}
                                className="w-full flex items-center justify-between p-2.5 bg-blue-50 dark:bg-blue-900/20 text-blue-800 dark:text-blue-300"
                            >
                                <span>📸 <strong>Can't access camera?</strong></span>
                                <ChevronDown size={16} className={`transition-transform ${showAndroidNote ? 'rotate-180' : ''}`} />
                            </button>
                            {showAndroidNote && (
                                <p className="p-2.5 text-blue-700 dark:text-blue-300 bg-blue-50/50 dark:bg-blue-900/10">
                                    Due to Telegram limitations on Android, you can't use the camera directly.
                                    Please take photos with your camera app first, then select them from your gallery.
                                </p>
                            )}
                        </div>
                    )}
                    <div className="flex gap-2 overflow-x-auto pb-2">
                        {images.map((img, idx) => (
                            <div key={idx} className="relative w-24 h-24 flex-shrink-0 rounded-lg overflow-hidden border border-gray-200">
                                <img src={
                                    img.startsWith('http') ? img :
                                        (img.startsWith('/') ? `${API_URL}${img}` :
                                            `${API_URL}/proxy/image/${img}`)
                                }
                                    className="w-full h-full object-cover"
                                    alt={`Uploaded ${idx}`}
                                    onError={(e) => {
                                        // Fallback logic
                                        const target = e.target;
                                        if (img.includes('.') && !target.src.includes('static')) {
                                            target.src = `${API_URL}${img}`;
                                        }
                                    }}
                                />
                                {!isEdit && (
                                    <button type="button" onClick={() => removeImage(idx)} className="absolute top-1 right-1 bg-black/50 text-white rounded-full p-1">
                                        <X size={12} />
                                    </button>
                                )}
                            </div>
                        ))}
                        {images.length < 10 && !isEdit && (
                            <>
                                <button
                                    type="button"
                                    onClick={() => imageInputRef.current?.click()}
                                    className="w-24 h-24 flex flex-col items-center justify-center border-2 border-dashed border-gray-300 rounded-lg cursor-pointer hover:bg-gray-50 dark:hover:bg-zinc-800"
                                >
                                    <Upload size={24} className="text-gray-400" />
                                    <span className="text-xs text-gray-400 mt-1">Add Photo</span>
                                </button>
                                <input
                                    ref={imageInputRef}
                                    type="file"
                                    multiple
                                    accept="image/*"
                                    {...(!isAndroid && { capture: "environment" })} // Only enable camera on non-Android
                                    onChange={handleImageUpload}
                                    className="hidden"
                                    style={{ display: 'none' }}
                                />
                            </>
                        )}
                    </div>
                </div>

                {/* Title */}
                <div ref={fieldRefs.title}>
                    <label className={`block text-sm font-medium mb-1 ${fieldErrors.title ? 'text-red-500' : ''}`}>Title *</label>
                    <input type="text" value={title} onChange={e => { setTitle(e.target.value); setFieldErrors(prev => ({...prev, title: undefined})); }} disabled={isEdit} className={`w-full p-3 rounded-xl bg-gray-100 dark:bg-zinc-800 focus:ring-2 ring-blue-500 disabled:opacity-60 ${fieldErrors.title ? 'border-2 border-red-500' : 'border-none'}`} placeholder="Item name" />
                    {fieldErrors.title && <p className="text-red-500 text-xs mt-1">{fieldErrors.title}</p>}
                </div>

                {/* Category */}
                <div ref={fieldRefs.category}>
                    <label className={`block text-sm font-medium mb-1 ${fieldErrors.category ? 'text-red-500' : ''}`}>Category *</label>
                    <select value={categoryId} onChange={e => { setCategoryId(e.target.value); setFieldErrors(prev => ({...prev, category: undefined})); }} disabled={isEdit} className={`w-full p-3 rounded-xl bg-gray-100 dark:bg-zinc-800 focus:ring-2 ring-blue-500 disabled:opacity-60 ${fieldErrors.category ? 'border-2 border-red-500' : 'border-none'}`}>
                        <option value="">Select Category</option>
                        {categories.map(c => (
                            c.children && c.children.length > 0 ? (
                                <optgroup key={c.id} label={`${c.emoji || ''} ${c.name}`}>
                                    {c.children.map(child => (
                                        <option key={child.id} value={child.id}>{child.name}</option>
                                    ))}
                                </optgroup>
                            ) : (
                                <option key={c.id} value={c.id}>{c.emoji || ''} {c.name}</option>
                            )
                        ))}
                    </select>
                </div>

                {/* Price */}
                <div ref={fieldRefs.price}>
                    <label className={`block text-sm font-medium mb-1 ${fieldErrors.price ? 'text-red-500' : ''}`}>Price (ETB) *</label>
                    <input type="number" value={price} onChange={e => { setPrice(e.target.value); setFieldErrors(prev => ({...prev, price: undefined})); }} className={`w-full p-3 rounded-xl bg-gray-100 dark:bg-zinc-800 focus:ring-2 ring-blue-500 ${fieldErrors.price ? 'border-2 border-red-500' : 'border-none'}`} placeholder="0.00" />
                    {fieldErrors.price && <p className="text-red-500 text-xs mt-1">{fieldErrors.price}</p>}
                </div>

                {/* Price Type */}
                <div>
                    <label className="block text-sm font-medium mb-2">Price Type *</label>
                    <div className="flex gap-3">
                        <button
                            type="button"
                            onClick={() => setIsNegotiable(false)}
                            className={`flex-1 p-3 rounded-xl border-2 transition-all ${
                                !isNegotiable
                                    ? 'border-blue-500 bg-blue-50 dark:bg-blue-900/20 text-blue-700 dark:text-blue-300'
                                    : 'border-gray-200 dark:border-zinc-700 bg-gray-50 dark:bg-zinc-800'
                            }`}
                        >
                            <div className="font-medium">Fixed Price</div>
                            <div className="text-xs mt-1 opacity-70">Non-negotiable</div>
                        </button>
                        <button
                            type="button"
                            onClick={() => setIsNegotiable(true)}
                            className={`flex-1 p-3 rounded-xl border-2 transition-all ${
                                isNegotiable
                                    ? 'border-blue-500 bg-blue-50 dark:bg-blue-900/20 text-blue-700 dark:text-blue-300'
                                    : 'border-gray-200 dark:border-zinc-700 bg-gray-50 dark:bg-zinc-800'
                            }`}
                        >
                            <div className="font-medium">Negotiable</div>
                            <div className="text-xs mt-1 opacity-70">Open to offers</div>
                        </button>
                    </div>
                </div>

                {/* Condition */}
                <div>
                    <label className="block text-sm font-medium mb-2">Condition</label>
                    <div className="grid grid-cols-5 gap-2">
                        {[
                            { value: 'brand_new', label: 'Brand New',  emoji: '🆕' },
                            { value: 'like_new',  label: 'Like New',   emoji: '✨' },
                            { value: 'good',      label: 'Good',       emoji: '👍' },
                            { value: 'fair',      label: 'Fair',       emoji: '🔄' },
                            { value: 'for_parts', label: 'For Parts',  emoji: '🔧' },
                        ].map(opt => (
                            <button
                                key={opt.value}
                                type="button"
                                onClick={() => setCondition(condition === opt.value ? '' : opt.value)}
                                className={`flex flex-col items-center gap-1 p-2 rounded-xl border-2 transition-all ${
                                    condition === opt.value
                                        ? 'border-blue-500 bg-blue-50 dark:bg-blue-900/20 text-blue-700 dark:text-blue-300'
                                        : 'border-gray-200 dark:border-zinc-700 bg-gray-50 dark:bg-zinc-800'
                                }`}
                            >
                                <span className="text-xl">{opt.emoji}</span>
                                <span className="text-[10px] font-medium leading-tight text-center">{opt.label}</span>
                            </button>
                        ))}
                    </div>
                </div>

                {/* Description */}
                <div>
                    <label className="block text-sm font-medium mb-1">Description</label>
                    <textarea value={description} onChange={e => setDescription(e.target.value)} disabled={isEdit} className="w-full p-3 rounded-xl bg-gray-100 dark:bg-zinc-800 border-none focus:ring-2 ring-blue-500 min-h-[100px] disabled:opacity-60" placeholder="Details about the item..." />
                </div>

                <div>
                    <label className="block text-sm font-medium mb-1">Company/Seller Name (Optional)</label>
                    <input type="text" value={sellerName} onChange={e => setSellerName(e.target.value)} disabled={isEdit} className="w-full p-3 rounded-xl bg-gray-100 dark:bg-zinc-800 border-none focus:ring-2 ring-blue-500 disabled:opacity-60" placeholder="e.g. Acme corp or John Doe" />
                </div>

                {/* Phone */}
                <div ref={fieldRefs.phone}>
                    <label className={`block text-sm font-medium mb-1 ${fieldErrors.phone ? 'text-red-500' : ''}`}>Phone Number (Mandatory) *</label>
                    <input
                        type="tel"
                        value={phone}
                        onChange={e => {
                            const val = e.target.value.replace(/\D/g, ''); // Only numbers
                            if (val.length <= 10) {
                                setPhone(val);
                                setFieldErrors(prev => ({...prev, phone: undefined}));
                            }
                        }}
                        disabled={isEdit}
                        className={`w-full p-3 rounded-xl bg-gray-100 dark:bg-zinc-800 focus:ring-2 ring-blue-500 disabled:opacity-60 ${fieldErrors.phone ? 'border-2 border-red-500' : 'border-none'}`}
                        placeholder="09... or 07..."
                    />
                    {fieldErrors.phone ? <p className="text-red-500 text-xs mt-1">{fieldErrors.phone}</p> : <p className="text-xs text-gray-500 mt-1">Must be 10 digits, starting with 09 or 07.</p>}
                </div>

                {/* Payment Screenshot */}
                {paymentRequired && <div ref={fieldRefs.payment}>
                    <label className={`block text-sm font-medium mb-2 ${fieldErrors.payment ? 'text-red-500' : ''}`}>Payment Verification *</label>
                    {fieldErrors.payment && <p className="text-red-500 text-xs mb-1">{fieldErrors.payment}</p>}
                    <div className={`rounded-xl p-4 bg-gray-50 dark:bg-zinc-900 ${fieldErrors.payment ? 'border-2 border-red-500' : 'border border-gray-200 dark:border-zinc-800'}`}>
                        <p className="text-sm text-gray-600 dark:text-gray-400 mb-3">
                            Upload a screenshot of your payment receipt.
                        </p>

                        {paymentScreenshot ? (
                            <div className="relative w-full max-w-[200px] aspect-[3/4] rounded-lg overflow-hidden border border-gray-200">
                                <img
                                    src={
                                        paymentScreenshot.startsWith('http') ? paymentScreenshot :
                                            (paymentScreenshot.startsWith('/') ? `${API_URL}${paymentScreenshot}` :
                                                `${API_URL}/proxy/image/${paymentScreenshot}`)
                                    }
                                    className="w-full h-full object-cover"
                                    onError={(e) => {
                                        if (paymentScreenshot.includes('.') && !e.target.src.includes('static')) {
                                            e.target.src = `${API_URL}${paymentScreenshot}`;
                                        }
                                    }}
                                />
                                <button
                                    type="button"
                                    onClick={() => setPaymentScreenshot("")}
                                    className={`absolute top-2 right-2 bg-black/50 text-white rounded-full p-1 ${isEdit ? 'hidden' : ''}`}
                                >
                                    <X size={16} />
                                </button>
                            </div>
                        ) : (
                            <>
                                <button
                                    type="button"
                                    onClick={() => !isEdit && paymentInputRef.current?.click()}
                                    className={`flex items-center gap-3 cursor-pointer ${isEdit ? 'pointer-events-none opacity-60' : ''}`}
                                    disabled={isEdit}
                                >
                                    <div className="w-16 h-16 flex items-center justify-center bg-gray-200 dark:bg-zinc-800 rounded-lg text-gray-400">
                                        <Upload size={24} />
                                    </div>
                                    <span className="text-blue-600 font-medium">Upload Screenshot</span>
                                </button>
                                <input
                                    ref={paymentInputRef}
                                    type="file"
                                    accept="image/*"
                                    {...(!isAndroid && { capture: "environment" })} // Only enable camera on non-Android
                                    onChange={handlePaymentUpload}
                                    disabled={isEdit}
                                    className="hidden"
                                    style={{ display: 'none' }}
                                />
                            </>
                        )}
                    </div>
                </div>}

                {/* Submit */}
                {/* Actions */}
                <div className="flex gap-3 pt-4">
                    <button type="button" onClick={() => navigate(-1)} className="flex-1 btn py-4 text-lg font-bold bg-gray-200 text-gray-800 hover:bg-gray-300 dark:bg-zinc-800 dark:text-white dark:hover:bg-zinc-700">
                        Cancel
                    </button>
                    <button type="submit" disabled={submitting} className="flex-[2] btn btn-primary py-4 text-lg font-bold bg-blue-600 hover:bg-blue-700 disabled:opacity-50">
                        {submitting ? "Saving..." : (isEdit ? "Update Listing" : "Create Listing")}
                    </button>
                </div>


            </form>
        </div>
    );
};

export default CreateEditPost;
