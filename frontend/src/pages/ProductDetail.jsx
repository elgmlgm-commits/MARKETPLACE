import React, { useEffect, useState, useRef, useCallback } from 'react';
import { useParams, Link, useNavigate } from 'react-router-dom';
import api, { API_URL } from '../lib/api';
import { ArrowLeft, User, Edit, Heart, Star, Trash2, Send } from 'lucide-react';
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

    // Comments & Rating
    const [comments, setComments] = useState([]);
    const [newRating, setNewRating] = useState(0);
    const [newComment, setNewComment] = useState('');
    const [submittingComment, setSubmittingComment] = useState(false);

    // Swipe handling — hooks must be before any early returns
    const touchStartX = useRef(0);
    const touchEndX = useRef(0);
    const swiping = useRef(false);

    const handleTouchStart = useCallback((e) => {
        touchStartX.current = e.touches[0].clientX;
        swiping.current = true;
    }, []);

    const handleTouchMove = useCallback((e) => {
        touchEndX.current = e.touches[0].clientX;
    }, []);

    const handleTouchEnd = useCallback(() => {
        if (!swiping.current) return;
        swiping.current = false;
        const diff = touchStartX.current - touchEndX.current;
        const threshold = 50;
        const imgCount = post?.images?.length || 0;

        if (diff > threshold && activeIdx < imgCount - 1) {
            setActiveIdx(prev => prev + 1);
        } else if (diff < -threshold && activeIdx > 0) {
            setActiveIdx(prev => prev - 1);
        }
    }, [activeIdx, post]);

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

                // Fetch comments
                try {
                    const commentsRes = await api.get(`/posts/${id}/comments`);
                    setComments(commentsRes.data);
                } catch (err) {
                    console.error("Failed to fetch comments", err);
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

    const resolveUrl = (img) => {
        if (!img) return null;
        if (img.startsWith('http')) return img;
        if (img.startsWith('/')) return `${BACKEND_URL}${img}`;
        return `${BACKEND_URL}/proxy/image/${img}`;
    };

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

                {/* Swipeable Image Gallery */}
                <div
                    className="aspect-square bg-gray-200 dark:bg-zinc-800 relative select-none overflow-hidden"
                    onTouchStart={handleTouchStart}
                    onTouchMove={handleTouchMove}
                    onTouchEnd={handleTouchEnd}
                >
                    <div
                        className="flex h-full transition-transform duration-300 ease-out"
                        style={{ transform: `translateX(-${activeIdx * 100}%)` }}
                    >
                        {images.length > 0 ? images.map((img, idx) => (
                            <img
                                key={idx}
                                src={resolveUrl(img)}
                                className="w-full h-full object-cover flex-shrink-0"
                                alt={`Product ${idx + 1}`}
                                draggable={false}
                                loading={idx === 0 ? "eager" : "lazy"}
                            />
                        )) : (
                            <div className="w-full h-full flex items-center justify-center text-gray-400">No Image</div>
                        )}
                    </div>

                    {/* Image Counter */}
                    {images.length > 1 && (
                        <div className="absolute bottom-4 right-4 bg-black/60 text-white text-xs px-2 py-1 rounded-full backdrop-blur-md">
                            {activeIdx + 1} / {images.length}
                        </div>
                    )}
                </div>

                {/* Dot Indicators */}
                {images.length > 1 && (
                    <div className="flex justify-center gap-1.5 py-3 bg-white dark:bg-zinc-900 border-b dark:border-zinc-800">
                        {images.map((_, idx) => (
                            <button
                                key={idx}
                                onClick={() => setActiveIdx(idx)}
                                className={`rounded-full transition-all ${activeIdx === idx ? 'w-6 h-2 bg-blue-600' : 'w-2 h-2 bg-gray-300 dark:bg-zinc-600'}`}
                            />
                        ))}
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
                        <div className="flex items-center gap-3 flex-wrap">
                            <span className="text-xl font-bold text-blue-600 dark:text-blue-400">{post.price} ETB</span>
                            {post.is_negotiable && (
                                <span className="px-3 py-1 bg-green-100 dark:bg-green-900/30 text-green-700 dark:text-green-400 text-sm font-medium rounded-full">
                                    Negotiable
                                </span>
                            )}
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
                            <div className="flex-1">
                                <p className="text-sm font-semibold">Seller Info</p>
                                <p className="text-sm text-gray-500 flex flex-col">
                                    {/* Name or Username */}
                                    <span className="font-bold text-gray-700 dark:text-gray-300">
                                        {post.seller_name ? post.seller_name : (post.contact_info ? `@${post.contact_info.replace('@', '')}` : 'No Name')}
                                    </span>

                                    {/* Contact Method */}
                                    <span className="text-xs flex items-center gap-2 mt-1">
                                        {post.contact_info ? (
                                            <a
                                                href={`https://t.me/${post.contact_info.replace('@', '')}`}
                                                target="_blank"
                                                className="text-blue-600 dark:text-blue-400 hover:underline"
                                            >
                                                @{post.contact_info.replace('@', '')}
                                            </a>
                                        ) : post.phone && (
                                            <a
                                                href={`sms:${post.phone}`}
                                                className="text-purple-600 dark:text-purple-400 hover:underline"
                                            >
                                                📱 SMS Available
                                            </a>
                                        )}
                                        {post.contact_info && post.phone && (
                                            <span>•</span>
                                        )}
                                        {post.phone && (
                                            <a
                                                href={`tel:${post.phone}`}
                                                className="text-green-600 dark:text-green-400 hover:underline"
                                            >
                                                {post.phone}
                                            </a>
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

                        {/* Reviews & Ratings */}
                        <div className="mt-6">
                            <div className="flex items-center justify-between mb-3">
                                <h3 className="font-semibold">Reviews</h3>
                                {post.comment_count > 0 && (
                                    <div className="flex items-center gap-1 text-sm text-gray-500">
                                        <Star size={14} className="text-yellow-500 fill-yellow-500" />
                                        <span className="font-semibold text-gray-700 dark:text-gray-300">{post.average_rating}</span>
                                        <span>({post.comment_count})</span>
                                    </div>
                                )}
                            </div>

                            {/* Write a review */}
                            {!isOwner && (() => {
                                // Check if user already has a review
                                const tgUser = window.Telegram?.WebApp?.initDataUnsafe?.user;
                                const userReview = tgUser ? comments.find(c => c.username === tgUser.username) : null;

                                return (
                                    <div className="bg-gray-50 dark:bg-zinc-800 rounded-lg p-3 mb-4">
                                        <p className="text-sm text-gray-500 mb-2">
                                            {userReview ? 'Update your rating' : 'Rate this product'}
                                        </p>
                                        <div className="flex gap-1 mb-2">
                                            {[1, 2, 3, 4, 5].map(star => (
                                                <button
                                                    key={star}
                                                    onClick={() => setNewRating(star)}
                                                    className="p-0.5"
                                                >
                                                    <Star
                                                        size={24}
                                                        className={star <= newRating ? 'text-yellow-500 fill-yellow-500' : 'text-gray-300 dark:text-zinc-600'}
                                                    />
                                                </button>
                                            ))}
                                        </div>
                                        {newRating > 0 && (
                                            <div className="flex gap-2">
                                                <input
                                                    type="text"
                                                    value={newComment}
                                                    onChange={e => setNewComment(e.target.value)}
                                                    placeholder="Write a review (optional)"
                                                    className="flex-1 border dark:border-zinc-700 dark:bg-zinc-900 rounded-lg px-3 py-2 text-sm"
                                                />
                                                <button
                                                    disabled={submittingComment}
                                                    onClick={async () => {
                                                        setSubmittingComment(true);
                                                        try {
                                                            const res = await api.post(`/posts/${id}/comments`, {
                                                                rating: newRating,
                                                                text: newComment || null
                                                            });

                                                            // If updating, replace existing comment
                                                            if (userReview) {
                                                                setComments(comments.map(c => c.id === res.data.id ? res.data : c));
                                                            } else {
                                                                setComments([res.data, ...comments]);
                                                            }

                                                            setNewRating(0);
                                                            setNewComment('');

                                                            // Refetch post to get updated stats
                                                            const updatedPost = await api.get(`/posts/${id}`);
                                                            setPost(updatedPost.data);
                                                        } catch (e) {
                                                            alert("Failed to submit review");
                                                        } finally {
                                                            setSubmittingComment(false);
                                                        }
                                                    }}
                                                    className="bg-blue-500 text-white px-3 py-2 rounded-lg hover:bg-blue-600 disabled:opacity-50"
                                                >
                                                    <Send size={16} />
                                                </button>
                                            </div>
                                        )}
                                        {userReview && newRating === 0 && (
                                            <p className="text-xs text-gray-400 mt-2">
                                                You rated this {userReview.rating} ⭐ - Click stars above to update
                                            </p>
                                        )}
                                    </div>
                                );
                            })()}

                            {/* Comments list */}
                            {comments.length === 0 ? (
                                <p className="text-sm text-gray-400 text-center py-4">No reviews yet</p>
                            ) : (
                                <div className="space-y-3">
                                    {comments.map(c => {
                                        const tgUser = window.Telegram?.WebApp?.initDataUnsafe?.user;
                                        const canDelete = tgUser && c.username && tgUser.username === c.username;
                                        return (
                                            <div key={c.id} className="bg-gray-50 dark:bg-zinc-800 rounded-lg p-3">
                                                <div className="flex items-center justify-between mb-1">
                                                    <div className="flex items-center gap-2">
                                                        <span className="text-sm font-semibold">{c.username ? `@${c.username}` : 'User'}</span>
                                                        <div className="flex">
                                                            {[1, 2, 3, 4, 5].map(s => (
                                                                <Star key={s} size={12} className={s <= c.rating ? 'text-yellow-500 fill-yellow-500' : 'text-gray-300'} />
                                                            ))}
                                                        </div>
                                                    </div>
                                                    {canDelete && (
                                                        <button
                                                            onClick={async () => {
                                                                try {
                                                                    await api.delete(`/posts/${id}/comments/${c.id}`);
                                                                    setComments(comments.filter(x => x.id !== c.id));
                                                                    setPost(prev => ({
                                                                        ...prev,
                                                                        comment_count: Math.max(0, (prev.comment_count || 0) - 1)
                                                                    }));
                                                                } catch (e) {
                                                                    console.error("Delete comment failed", e);
                                                                }
                                                            }}
                                                            className="text-gray-400 hover:text-red-500 p-1"
                                                        >
                                                            <Trash2 size={14} />
                                                        </button>
                                                    )}
                                                </div>
                                                {c.text && <p className="text-sm text-gray-600 dark:text-gray-300">{c.text}</p>}
                                                <p className="text-xs text-gray-400 mt-1">{new Date(c.created_at).toLocaleDateString()}</p>
                                            </div>
                                        );
                                    })}
                                </div>
                            )}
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
                        {post.contact_info ? (
                            <a href={`https://t.me/${post.contact_info.replace('@', '').replace('https://t.me/', '')}`}
                                target="_blank"
                                className="flex-1 block text-center btn btn-primary py-3 text-lg bg-blue-500 hover:bg-blue-600"
                            >
                                💬 Chat
                            </a>
                        ) : post.phone && (
                            <a href={`sms:${post.phone}`}
                                className="flex-1 block text-center btn btn-primary py-3 text-lg bg-purple-500 hover:bg-purple-600"
                            >
                                💬 SMS
                            </a>
                        )}
                        {post.phone && (
                            <a href={`tel:${post.phone}`}
                                className="flex-1 block text-center btn btn-primary py-3 text-lg bg-green-500 hover:bg-green-600"
                            >
                                📞 Call
                            </a>
                        )}
                    </div>
                )
            }
        </div >
    );
};

export default ProductDetail;
