import React, { useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import api, { API_URL } from '../lib/api';
import { ArrowLeft, Upload, X, Loader2 } from 'lucide-react';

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
    const [description, setDescription] = useState("");
    const [categoryId, setCategoryId] = useState("");
    const [phone, setPhone] = useState("");
    const [contactInfo, setContactInfo] = useState("");
    const [images, setImages] = useState([]); // List of strings (IDs or URLs)
    const [paymentImage, setPaymentImage] = useState(""); // Single string (URL)

    // Initial Fetch
    useEffect(() => {
        const init = async () => {
            setLoading(true);
            try {
                // Fetch Categories
                const catRes = await api.get('/posts/categories');
                setCategories(catRes.data);

                // If Edit, Fetch Post
                if (isEdit) {
                    const postRes = await api.get(`/posts/${id}`);
                    const p = postRes.data;
                    setTitle(p.title);
                    setPrice(p.price);
                    setDescription(p.description);
                    setCategoryId(p.category_id);
                    setPhone(p.phone || "");
                    setContactInfo(p.contact_info || "");
                    setContactInfo(p.contact_info || "");
                    setImages(p.images || []);
                    if (p.payment?.screenshot_file_id) {
                        setPaymentImage(p.payment.screenshot_file_id);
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

        // Debug: Log Init Data status
        const tgData = window.Telegram?.WebApp?.initData;
        if (!tgData) {
            console.warn("Telegram Init Data missing!");
            // alert("Debug: No Connection to Telegram (InitData Missing)"); // Uncomment if needed for user debugging
        }
    }, [id, isEdit]);

    const handleImageUpload = async (e) => {
        const files = Array.from(e.target.files);
        if (files.length === 0) return;

        setSubmitting(true);
        try {
            const newImages = [];
            for (const file of files) {
                const formData = new FormData();
                formData.append('file', file);

                const res = await api.post('/upload/', formData, {
                    headers: { 'Content-Type': 'multipart/form-data' }
                });
                newImages.push(res.data.url);
            }
            setImages([...images, ...newImages]);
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

    const handleSubmit = async (e) => {
        e.preventDefault();
        if (!title || !price || !categoryId || images.length === 0) {
            alert("Please fill required fields and upload at least one image.");
            return;
        }

        setSubmitting(true);
        const payload = {
            title,
            price: parseFloat(price),
            description,
            category_id: parseInt(categoryId),
            phone,
            contact_info: contactInfo,
            contact_info: contactInfo,
            images,
            payment_screenshot: paymentImage || null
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
            alert("Failed to save: " + JSON.stringify(error.response?.data || error.message));
        } finally {
            setSubmitting(false);
        }
    };

    if (loading) return <div className="flex justify-center p-10"><Loader2 className="animate-spin" /></div>;

    return (
        <div className="p-4 pb-24 max-w-2xl mx-auto">
            <header className="flex items-center gap-3 mb-6">
                <button onClick={() => navigate(-1)} className="p-2 rounded-full hover:bg-gray-100 dark:hover:bg-zinc-800">
                    <ArrowLeft size={24} />
                </button>
                <h1 className="text-xl font-bold">{isEdit ? "Edit Listing" : "New Listing"}</h1>
            </header>

            <form onSubmit={handleSubmit} className="space-y-4">
                {/* Images */}
                <div>
                    <label className="block text-sm font-medium mb-2">Images (Max 6)</label>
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
                                <button type="button" onClick={() => removeImage(idx)} className="absolute top-1 right-1 bg-black/50 text-white rounded-full p-1">
                                    <X size={12} />
                                </button>
                            </div>
                        ))}
                        {images.length < 6 && (
                            <label className="w-24 h-24 flex flex-col items-center justify-center border-2 border-dashed border-gray-300 rounded-lg cursor-pointer hover:bg-gray-50 dark:hover:bg-zinc-800">
                                <Upload size={24} className="text-gray-400" />
                                <span className="text-xs text-gray-400 mt-1">Add</span>
                                <input type="file" multiple accept="image/*" onChange={handleImageUpload} className="hidden" />
                            </label>
                        )}
                    </div>
                </div>

                {/* Title */}
                <div>
                    <label className="block text-sm font-medium mb-1">Title *</label>
                    <input type="text" value={title} onChange={e => setTitle(e.target.value)} className="w-full p-3 rounded-xl bg-gray-100 dark:bg-zinc-800 border-none focus:ring-2 ring-blue-500" placeholder="Item name" required />
                </div>

                {/* Category */}
                <div>
                    <label className="block text-sm font-medium mb-1">Category *</label>
                    <select value={categoryId} onChange={e => setCategoryId(e.target.value)} className="w-full p-3 rounded-xl bg-gray-100 dark:bg-zinc-800 border-none focus:ring-2 ring-blue-500" required>
                        <option value="">Select Category</option>
                        {categories.map(c => (
                            <option key={c.id} value={c.id}>{c.name}</option>
                        ))}
                    </select>
                </div>

                {/* Price */}
                <div>
                    <label className="block text-sm font-medium mb-1">Price (ETB) *</label>
                    <input type="number" value={price} onChange={e => setPrice(e.target.value)} className="w-full p-3 rounded-xl bg-gray-100 dark:bg-zinc-800 border-none focus:ring-2 ring-blue-500" placeholder="0.00" required />
                </div>

                {/* Description */}
                <div>
                    <label className="block text-sm font-medium mb-1">Description</label>
                    <textarea value={description} onChange={e => setDescription(e.target.value)} className="w-full p-3 rounded-xl bg-gray-100 dark:bg-zinc-800 border-none focus:ring-2 ring-blue-500 min-h-[100px]" placeholder="Details about the item..." />
                </div>

                {/* Phone */}
                <div>
                    <label className="block text-sm font-medium mb-1">Phone Number</label>
                    <input type="tel" value={phone} onChange={e => setPhone(e.target.value)} className="w-full p-3 rounded-xl bg-gray-100 dark:bg-zinc-800 border-none focus:ring-2 ring-blue-500" placeholder="e.g., 0911..." />
                </div>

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
