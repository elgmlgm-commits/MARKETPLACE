import React, { useEffect, useState } from 'react';
import { useParams, Link, useNavigate } from 'react-router-dom';
import api, { API_URL } from '../lib/api';
import { ArrowLeft, User, Edit, Heart } from 'lucide-react';
import ProductCard from '../components/ProductCard';

const ProductDetail = () => {
    const { id } = useParams();
    const navigate = useNavigate();
    const [post, setPost] = useState(null);
    const [loading, setLoading] = useState(true);
    const [isOwner, setIsOwner] = useState(false);
    const [activeIdx, setActiveIdx] = useState(0);
    const [isLiked, setIsLiked] = useState(false);

    // Edit State
    const [isEditing, setIsEditing] = useState(false);
    const [formData, setFormData] = useState({});

    const [morePosts, setMorePosts] = useState([]);

    useEffect(() => {
        const fetchData = async () => {
            setLoading(true);
            try {
                const res = await api.get(`/posts/${id}`);
                setPost(res.data);
                setIsLiked(res.data.is_favorited || false);
                setFormData({
                    title: res.data.title,
                    price: res.data.price,
                    description: res.data.description,
                    phone: res.data.phone
                });

                // Check ownership
                const tgUser = window.Telegram?.WebApp?.initDataUnsafe?.user;
                if (tgUser && res.data.seller?.telegram_id === tgUser.id) {
                    setIsOwner(true);
                }

                // Fetch more from seller
                if (res.data.seller_id) {
                    try {
                        const moreRes = await api.get(`/posts/?seller_id=${res.data.seller_id}&limit=6`);
                        setMorePosts(moreRes.data.filter(p => p.id !== res.data.id));
                    } catch (err) {
                        console.error("Failed to fetch more posts", err);
                    }
                }

            } catch (e) {
                console.error(e);
            } finally {
                setLoading(false);
            }
        };
        fetchData();
    }, [id]);

    const handleUpdate = async () => {
        try {
            const res = await api.put(`/posts/${id}`, formData);
            setPost(res.data);
            setIsEditing(false);
        } catch (e) {
            alert("Failed to update: " + e.message);
        }
    };

    const handleDelete = async () => {
        if (!confirm("Are you sure you want to delete this listing?")) return;
        try {
            await api.delete(`/posts/${id}`);
            // navigate('/'); // Need to import useNavigate properly
            window.location.href = '/';
        } catch (e) {
            alert("Failed to delete: " + e.message);
        }
    };

    if (loading) return <div className="p-4 text-center">Loading...</div>;
    if (!post) return <div className="p-4 text-center">Item not found.</div>;

    const BACKEND_URL = "https://marketplace-90bl.onrender.com";

    const images = post.images && post.images.length > 0 ? post.images : [];
    const activeImage = images[activeIdx];
    let displayUrl = activeImage;
    if (displayUrl && !displayUrl.startsWith('http')) {
        if (displayUrl.startsWith('/')) {
            displayUrl = `${BACKEND_URL}${displayUrl}`;
        } else {
            displayUrl = `${BACKEND_URL}/proxy/image/${displayUrl}`;
        }
    }

    return (
        <div className="pb-32">
            <div className="relative">
                <Link to="/" className="absolute top-4 left-4 z-10 bg-white/50 p-2 rounded-full backdrop-blur-md hover:bg-white transition-colors">
                    <ArrowLeft size={20} />
                </Link>

                {isOwner && !isEditing && (
                    <div className="absolute top-4 right-4 z-10 flex gap-2">
                        <button onClick={() => navigate(`/edit/${id}`)} className="bg-white/90 p-2 rounded-full shadow text-blue-600">
                            <Edit size={20} />
                        </button>
                        <button onClick={handleDelete} className="bg-white/90 p-2 rounded-full shadow text-red-600">
                            Del
                        </button>
                    </div>
                )}

                <div className="aspect-square bg-gray-200 dark:bg-zinc-800 relative select-none">
                    {displayUrl ? (
                        <img src={displayUrl} className="w-full h-full object-cover" alt="Product" />
                    ) : (
                        <div className="flex items-center justify-center h-full text-gray-400">No Image</div>
                    )}

                    {/* Image Counter */}
                    {images.length > 1 && (
                        <div className="absolute bottom-4 right-4 bg-black/60 text-white text-xs px-2 py-1 rounded-full backdrop-blur-md">
                            {activeIdx + 1} / {images.length}
                        </div>
                    )}
                </div>

                {/* Thumbnails */}
                {images.length > 1 && (
                    <div className="flex gap-2 overflow-x-auto p-4 scrollbar-hide bg-white dark:bg-zinc-900 border-b dark:border-zinc-800">
                        {images.map((img, idx) => {
                            let thumbUrl = img.startsWith('http') ? img : (img.startsWith('/') ? `${BACKEND_URL}${img}` : `${BACKEND_URL}/proxy/image/${img}`);
                            return (
                                <button
                                    key={idx}
                                    onClick={() => setActiveIdx(idx)}
                                    className={`relative w-16 h-16 rounded-lg overflow-hidden flex-shrink-0 border-2 transition-all ${activeIdx === idx ? 'border-blue-600 scale-105' : 'border-transparent opacity-70 hover:opacity-100'}`}
                                >
                                    <img src={thumbUrl} className="w-full h-full object-cover" />
                                </button>
                            );
                        })}
                    </div>
                )}
            </div>

            <div className="p-5">
                {isEditing ? (
                    <div className="space-y-3">
                        <input className="w-full border p-2 rounded" value={formData.title} onChange={e => setFormData({ ...formData, title: e.target.value })} placeholder="Title" />
                        <input className="w-full border p-2 rounded" type="number" value={formData.price} onChange={e => setFormData({ ...formData, price: parseFloat(e.target.value) })} placeholder="Price" />
                        <textarea className="w-full border p-2 rounded" value={formData.description} onChange={e => setFormData({ ...formData, description: e.target.value })} placeholder="Description" rows={4} />
                        <input className="w-full border p-2 rounded" value={formData.phone || ''} onChange={e => setFormData({ ...formData, phone: e.target.value })} placeholder="Phone" />
                        <div className="flex gap-2">
                            <button onClick={handleUpdate} className="bg-green-600 text-white px-4 py-2 rounded flex-1">Save</button>
                            <button onClick={() => setIsEditing(false)} className="bg-gray-500 text-white px-4 py-2 rounded flex-1">Cancel</button>
                        </div>
                    </div>
                ) : (
                    <>
                        <h1 className="text-2xl font-bold">{post.title}</h1>
                        <div className="flex items-center gap-3">
                            <span className="text-xl font-bold text-blue-600 dark:text-blue-400">{post.price} ETB</span>
                            <button
                                onClick={async () => {
                                    try {
                                        await api.post(`/posts/${id}/favorite`);
                                        setIsLiked(!isLiked);
                                    } catch (e) {
                                        console.error("Fav failed", e);
                                    }
                                }}
                                className={`p-2 rounded-full transition-colors ${isLiked ? 'bg-red-500 text-white' : 'bg-gray-100 dark:bg-zinc-800 text-gray-500 hover:bg-gray-200'}`}
                            >
                                <Heart size={24} fill={isLiked ? "currentColor" : "none"} />
                            </button>
                        </div>

                        <div className="mt-4 flex items-center gap-3 p-3 bg-gray-100 dark:bg-zinc-800 rounded-lg">
                            <div className="w-10 h-10 bg-gray-300 rounded-full flex items-center justify-center">
                                <User size={20} />
                            </div>
                            <div>
                                <p className="text-sm font-semibold">Seller Info</p>
                                <p className="text-sm text-gray-500 flex flex-col">
                                    {/* Name or Username */}
                                    <span className="font-bold text-gray-700 dark:text-gray-300">
                                        {post.seller_name ? post.seller_name : (post.contact_info ? `@${post.contact_info.replace('@', '')}` : 'No Name')}
                                    </span>

                                    {/* Username (if name exists) & Phone */}
                                    <span className="text-xs flex items-center gap-2 mt-1">
                                        {post.seller_name && post.contact_info && (
                                            <span>@{post.contact_info.replace('@', '')}</span>
                                        )}
                                        {post.seller_name && post.contact_info && post.phone && (
                                            <span>•</span>
                                        )}
                                        {post.phone && (
                                            <span>{post.phone}</span>
                                        )}
                                    </span>
                                </p>
                            </div>
                        </div>

                        <div className="mt-6">
                            <h3 className="font-semibold mb-2">Description</h3>
                            <p className="text-gray-600 dark:text-gray-300 leading-relaxed whitespace-pre-wrap">
                                {post.description}
                            </p>
                        </div>
                    </>
                )}

                {/* More From Seller */}
                {morePosts.length > 0 && (
                    <div className="mt-8 mb-20 animate-in fade-in slide-in-from-bottom-4">
                        <div className="flex justify-between items-center mb-3">
                            <h3 className="font-bold text-lg text-gray-800 dark:text-gray-100">More from this Seller</h3>
                        </div>
                        <div className="flex gap-4 overflow-x-auto pb-4 -mx-4 px-4 scrollbar-hide">
                            {morePosts.map(p => (
                                <div key={p.id} className="w-40 flex-shrink-0">
                                    <ProductCard post={p} />
                                </div>
                            ))}
                        </div>
                    </div>
                )}
            </div>

            {
                !isEditing && (
                    <div className="fixed bottom-16 left-0 right-0 p-4 bg-white dark:bg-zinc-900 border-t border-gray-200 dark:border-zinc-800 flex gap-3">
                        {post.contact_info && (
                            <a href={`https://t.me/${post.contact_info.replace('@', '').replace('https://t.me/', '')}`}
                                target="_blank"
                                className="flex-1 block text-center btn btn-primary py-3 text-lg bg-blue-500 hover:bg-blue-600"
                            >
                                Chat
                            </a>
                        )}
                        {post.phone && (
                            <a href={`tel:${post.phone}`}
                                className="flex-1 block text-center btn btn-primary py-3 text-lg bg-green-500 hover:bg-green-600"
                            >
                                Call
                            </a>
                        )}
                    </div>
                )
            }
        </div >
    );
};

export default ProductDetail;
