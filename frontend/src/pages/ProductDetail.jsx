import React, { useEffect, useState, useRef, useCallback } from 'react';
import { useParams, Link, useNavigate } from 'react-router-dom';
import api, { API_URL } from '../lib/api';
import { ArrowLeft, User, Edit, Heart, Star, Trash2, Send, Share, X, Maximize2, Link2 } from 'lucide-react';
import { FaTelegram, FaWhatsapp, FaFacebook } from 'react-icons/fa';
import { FaXTwitter } from 'react-icons/fa6';
import ProductCard from '../components/ProductCard';

const BOT_USERNAME = import.meta.env.VITE_BOT_USERNAME || 'ShopTeraETHbot';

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
    const [similarPosts, setSimilarPosts] = useState([]);

    // Comments & Rating
    const [comments, setComments] = useState([]);
    const [newRating, setNewRating] = useState(0);
    const [newComment, setNewComment] = useState('');
    const [submittingComment, setSubmittingComment] = useState(false);

    // Fullscreen image
    const [fullscreenIdx, setFullscreenIdx] = useState(null);

    // Message templates
    const [showOfferModal, setShowOfferModal] = useState(false);
    const [offerAmount, setOfferAmount] = useState('');

    // Share sheet
    const [showShareSheet, setShowShareSheet] = useState(false);
    const [shareCopied, setShareCopied] = useState(false);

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

                // Fetch similar listings (same category)
                if (res.data.category_id) {
                    try {
                        const simRes = await api.get(`/posts/?category_id=${res.data.category_id}&limit=10`);
                        setSimilarPosts(simRes.data.filter(p => p.id !== res.data.id).slice(0, 6));
                    } catch (err) {
                        console.error("Failed to fetch similar posts", err);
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
            window.location.href = '/';
        } catch (e) {
            alert("Failed to delete: " + e.message);
        }
    };

    const openChat = (text) => {
        const encoded = encodeURIComponent(text);
        if (post.contact_info) {
            const tg = window.Telegram?.WebApp;
            const url = `https://t.me/${post.contact_info.replace('@', '')}?text=${encoded}`;
            if (tg?.openLink) tg.openLink(url);
            else window.open(url, '_blank');
        } else if (post.phone) {
            window.open(`sms:${post.phone}?body=${encoded}`, '_blank');
        }
    };

    const getShareLink = () => `https://t.me/${BOT_USERNAME}?startapp=product_${id}`;
    const getSharePageUrl = () => `${window.location.origin}/share/product/${id}`;

    const openExternalLink = (url) => {
        // sms:, tel:, mailto: must use location.href — Telegram.openLink only handles https
        if (!url.startsWith('http')) {
            window.location.href = url;
            return;
        }
        const tg = window.Telegram?.WebApp;
        if (tg?.openLink) tg.openLink(url);
        else window.open(url, '_blank');
    };

    const handleShare = async () => {
        const sharePageUrl = getSharePageUrl();
        const shareText = `Check out: ${post.title} - ${post.price} ETB`;

        // Try native Web Share API — works in standard browsers outside Telegram
        if (navigator.share) {
            try {
                await navigator.share({ title: post.title, text: shareText, url: sharePageUrl });
                return;
            } catch (e) {
                if (e.name === 'AbortError') return; // user cancelled
            }
        }

        // Fallback: custom share sheet (Telegram WebView blocks intent:// and navigator.share)
        setShowShareSheet(true);
    };

    const copyShareLink = async () => {
        const sharePageUrl = getSharePageUrl();
        try {
            await navigator.clipboard.writeText(sharePageUrl);
        } catch {
            window.prompt('Copy link:', sharePageUrl);
            return;
        }
        setShareCopied(true);
        setTimeout(() => { setShareCopied(false); setShowShareSheet(false); }, 1500);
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

    const canContact = !isOwner && (post.contact_info || post.phone);

    return (
        <div className="pb-40">

            {/* Fullscreen Image Overlay */}
            {fullscreenIdx !== null && (
                <div className="fixed inset-0 z-50 bg-black flex flex-col">
                    <div className="flex justify-between items-center px-4 py-3">
                        <span className="text-white text-sm">{fullscreenIdx + 1} / {images.length}</span>
                        <button
                            onClick={() => setFullscreenIdx(null)}
                            className="text-white p-2 rounded-full hover:bg-white/10"
                        >
                            <X size={24} />
                        </button>
                    </div>
                    <div
                        className="flex-1 relative"
                        onTouchStart={(e) => { touchStartX.current = e.touches[0].clientX; }}
                        onTouchEnd={(e) => {
                            const diff = touchStartX.current - e.changedTouches[0].clientX;
                            if (diff > 50 && fullscreenIdx < images.length - 1) setFullscreenIdx(i => i + 1);
                            else if (diff < -50 && fullscreenIdx > 0) setFullscreenIdx(i => i - 1);
                        }}
                    >
                        <img
                            key={fullscreenIdx}
                            src={resolveUrl(images[fullscreenIdx])}
                            className="absolute inset-0 w-full h-full object-contain"
                            alt={`Product ${fullscreenIdx + 1}`}
                        />
                    </div>
                    {/* Dot indicators */}
                    {images.length > 1 && (
                        <div className="flex justify-center gap-1.5 py-4">
                            {images.map((_, idx) => (
                                <button key={idx} onClick={() => setFullscreenIdx(idx)}
                                    className={`rounded-full transition-all ${fullscreenIdx === idx ? 'w-6 h-2 bg-white' : 'w-2 h-2 bg-white/40'}`}
                                />
                            ))}
                        </div>
                    )}
                </div>
            )}

            {/* Share Sheet */}
            {showShareSheet && (
                <div className="fixed inset-0 z-50">
                    <div className="absolute inset-0 bg-black/40" onClick={() => setShowShareSheet(false)} />
                    <div className="absolute bottom-16 left-0 right-0 bg-white dark:bg-zinc-900 rounded-t-2xl shadow-2xl">
                        <div className="flex justify-center pt-3 pb-1">
                            <div className="w-10 h-1 bg-gray-300 dark:bg-zinc-600 rounded-full" />
                        </div>
                        <div className="flex items-center justify-between px-5 py-3 border-b border-gray-100 dark:border-zinc-800">
                            <h3 className="text-base font-bold">Share listing</h3>
                            <button onClick={() => setShowShareSheet(false)} className="p-1 rounded-full hover:bg-gray-100 dark:hover:bg-zinc-800">
                                <X size={20} />
                            </button>
                        </div>
                        <div className="grid grid-cols-4 gap-4 px-5 pt-5 pb-4">
                            {[
                                { label: 'Telegram', icon: <FaTelegram size={32} className="text-[#229ED9]" />, url: `https://t.me/share/url?url=${encodeURIComponent(getSharePageUrl())}&text=${encodeURIComponent(`Check out: ${post.title} - ${post.price} ETB`)}` },
                                { label: 'WhatsApp', icon: <FaWhatsapp size={32} className="text-[#25D366]" />, url: `https://wa.me/?text=${encodeURIComponent(`Check out: ${post.title} - ${post.price} ETB\n${getSharePageUrl()}`)}` },
                                { label: 'Facebook', icon: <FaFacebook size={32} className="text-[#1877F2]" />, url: `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(getSharePageUrl())}` },
                                { label: 'X / Twitter', icon: <FaXTwitter size={32} className="text-black dark:text-white" />, url: `https://twitter.com/intent/tweet?text=${encodeURIComponent(`Check out: ${post.title} - ${post.price} ETB`)}&url=${encodeURIComponent(getSharePageUrl())}` },
                            ].map(({ label, icon, url }) => (
                                <button key={label}
                                    onClick={() => { openExternalLink(url); setShowShareSheet(false); }}
                                    className="flex flex-col items-center gap-2">
                                    <div className="w-14 h-14 bg-gray-100 dark:bg-zinc-800 rounded-2xl flex items-center justify-center">
                                        {icon}
                                    </div>
                                    <span className="text-xs text-gray-600 dark:text-gray-400">{label}</span>
                                </button>
                            ))}
                        </div>
                        <div className="px-5 pb-10 pt-2 border-t border-gray-100 dark:border-zinc-800">
                            <button
                                onClick={copyShareLink}
                                className="w-full flex items-center justify-center gap-2 py-3.5 bg-gray-100 dark:bg-zinc-800 rounded-2xl text-sm font-semibold text-gray-700 dark:text-gray-200"
                            >
                                <Link2 size={16} />
                                {shareCopied ? 'Copied!' : 'Copy link'}
                            </button>
                        </div>
                    </div>
                </div>
            )}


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
                            <Trash2 size={20} />
                        </button>
                    </div>
                )}

                {/* Swipeable Image Gallery — tap to fullscreen */}
                <div
                    className="aspect-square bg-gray-200 dark:bg-zinc-800 relative select-none overflow-hidden cursor-zoom-in"
                    onTouchStart={handleTouchStart}
                    onTouchMove={handleTouchMove}
                    onTouchEnd={handleTouchEnd}
                    onClick={() => images.length > 0 && setFullscreenIdx(activeIdx)}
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

                    {/* Fullscreen hint */}
                    {images.length > 0 && (
                        <div className="absolute top-4 right-4 bg-black/50 text-white p-1.5 rounded-full pointer-events-none">
                            <Maximize2 size={14} />
                        </div>
                    )}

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
                        {/* Title + Price + Actions */}
                        <h1 className="text-2xl font-bold">{post.title}</h1>
                        <div className="flex items-center gap-3 flex-wrap mt-1">
                            <span className="text-xl font-bold text-blue-600 dark:text-blue-400">{post.price} ETB</span>
                            {post.is_negotiable && (
                                <span className="px-3 py-1 bg-green-100 dark:bg-green-900/30 text-green-700 dark:text-green-400 text-sm font-medium rounded-full">
                                    Negotiable
                                </span>
                            )}
                            {post.condition && (() => {
                                const conditionMap = {
                                    brand_new: { label: 'Brand New', emoji: '🆕', cls: 'bg-blue-100 dark:bg-blue-900/30 text-blue-700 dark:text-blue-400' },
                                    like_new:  { label: 'Like New',  emoji: '✨', cls: 'bg-purple-100 dark:bg-purple-900/30 text-purple-700 dark:text-purple-400' },
                                    good:      { label: 'Good',      emoji: '👍', cls: 'bg-green-100 dark:bg-green-900/30 text-green-700 dark:text-green-400' },
                                    fair:      { label: 'Fair',      emoji: '🔄', cls: 'bg-yellow-100 dark:bg-yellow-900/30 text-yellow-700 dark:text-yellow-400' },
                                    for_parts: { label: 'For Parts', emoji: '🔧', cls: 'bg-red-100 dark:bg-red-900/30 text-red-700 dark:text-red-400' },
                                };
                                const c = conditionMap[post.condition];
                                return c ? (
                                    <span className={`px-3 py-1 text-sm font-medium rounded-full ${c.cls}`}>
                                        {c.emoji} {c.label}
                                    </span>
                                ) : null;
                            })()}
                            <div className="flex gap-5 ml-auto items-center">
                                {/* Share Button */}
                                <button
                                    onClick={handleShare}
                                    className="p-2 rounded-full bg-gray-100 dark:bg-zinc-800 text-gray-500 hover:bg-gray-200 dark:hover:bg-zinc-700 transition-colors"
                                >
                                    <Share size={20} />
                                </button>
                                {/* Favorite Button */}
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
                                    <Heart size={20} fill={isLiked ? "currentColor" : "none"} />
                                </button>
                            </div>
                        </div>

                        {/* Seller Info */}
                        <div className="mt-4 flex items-center gap-3 p-3 bg-gray-100 dark:bg-zinc-800 rounded-lg">
                            <div className="w-10 h-10 bg-gray-300 rounded-full flex items-center justify-center">
                                <User size={20} />
                            </div>
                            <div className="flex-1">
                                <p className="text-sm font-semibold">Seller Info</p>
                                <p className="text-sm text-gray-500 flex flex-col">
                                    <span className="font-bold text-gray-700 dark:text-gray-300">
                                        {post.seller_name || (post.contact_info ? `@${post.contact_info.replace('@', '')}` : post.phone || 'Seller')}
                                    </span>
                                    <span className="text-xs flex items-center gap-2 mt-1">
                                        {post.contact_info && (
                                            <a href={`https://t.me/${post.contact_info.replace('@', '')}`} target="_blank" className="text-blue-600 dark:text-blue-400 hover:underline">
                                                @{post.contact_info.replace('@', '')}
                                            </a>
                                        )}
                                        {post.contact_info && post.phone && <span>•</span>}
                                        {post.phone && (
                                            <a href={`tel:${post.phone}`} className="text-green-600 dark:text-green-400 hover:underline">
                                                📞 {post.phone}
                                            </a>
                                        )}
                                    </span>
                                </p>
                            </div>
                        </div>

                        {/* Contact Actions */}
                        {canContact && (
                            <div className="mt-4 space-y-2">
                                <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide">Contact Seller</p>
                                <div className="flex gap-2">
                                    {post.contact_info ? (
                                        <>
                                            <button
                                                onClick={() => openChat(`Hi! Is "${post.title}" still available?`)}
                                                className="flex-1 py-2.5 px-3 border-2 border-blue-400 text-blue-600 dark:text-blue-400 rounded-xl text-sm font-semibold hover:bg-blue-50 dark:hover:bg-blue-900/20 transition-colors"
                                            >
                                                ✅ Is this Available?
                                            </button>
                                            <button
                                                onClick={() => setShowOfferModal(v => !v)}
                                                className={`flex-1 py-2.5 px-3 border-2 rounded-xl text-sm font-semibold transition-colors ${showOfferModal ? 'bg-orange-500 border-orange-500 text-white' : 'border-orange-400 text-orange-600 dark:text-orange-400 hover:bg-orange-50 dark:hover:bg-orange-900/20'}`}
                                            >
                                                💰 Make an Offer
                                            </button>
                                        </>
                                    ) : post.phone && (
                                        <a
                                            href={`tel:${post.phone}`}
                                            className="flex-1 py-2.5 px-3 border-2 border-green-400 text-green-600 dark:text-green-400 rounded-xl text-sm font-semibold text-center hover:bg-green-50 dark:hover:bg-green-900/20 transition-colors"
                                        >
                                            📞 Call Seller
                                        </a>
                                    )}
                                </div>
                                {/* Inline offer input */}
                                {showOfferModal && (
                                    <div className="rounded-xl border border-orange-200 dark:border-orange-800 bg-orange-50 dark:bg-orange-900/20 overflow-hidden">
                                        <div className="px-3 pt-3 pb-1">
                                            <p className="text-xs text-gray-500">
                                                Listed price: <span className="font-semibold text-gray-800 dark:text-gray-200">{post.price} ETB</span>
                                            </p>
                                        </div>
                                        <div className="flex items-stretch gap-0 p-2 pt-1">
                                            <input
                                                type="number"
                                                value={offerAmount}
                                                onChange={e => setOfferAmount(e.target.value)}
                                                placeholder="Your offer in ETB"
                                                className="flex-1 border border-r-0 border-gray-300 dark:border-zinc-600 rounded-l-xl px-3 py-3 text-sm font-semibold dark:bg-zinc-800 focus:outline-none focus:ring-2 focus:ring-orange-400 focus:z-10"
                                            />
                                            <button
                                                disabled={!offerAmount}
                                                onClick={() => {
                                                    openChat(`Hi! I'd like to offer ${offerAmount} ETB for your listing "${post.title}". Is that acceptable?`);
                                                    setShowOfferModal(false);
                                                    setOfferAmount('');
                                                }}
                                                className="bg-orange-500 hover:bg-orange-600 text-white px-4 rounded-r-xl font-semibold text-sm disabled:opacity-40 flex items-center justify-center gap-1.5 transition-colors"
                                            >
                                                <Send size={15} />
                                                Send
                                            </button>
                                        </div>
                                    </div>
                                )}
                            </div>
                        )}

                        {/* Description */}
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
                                const tgUser = window.Telegram?.WebApp?.initDataUnsafe?.user;
                                const userReview = tgUser ? comments.find(c => c.telegram_id === tgUser.id) : null;

                                return (
                                    <div className="bg-gray-50 dark:bg-zinc-800 rounded-lg p-3 mb-4">
                                        <p className="text-sm text-gray-500 mb-2">
                                            {userReview ? 'Update your rating' : 'Rate this product'}
                                        </p>
                                        <div className="flex gap-1 mb-2">
                                            {[1, 2, 3, 4, 5].map(star => (
                                                <button key={star} onClick={() => setNewRating(star)} className="p-0.5">
                                                    <Star size={24} className={star <= newRating ? 'text-yellow-500 fill-yellow-500' : 'text-gray-300 dark:text-zinc-600'} />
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
                                                            const res = await api.post(`/posts/${id}/comments`, { rating: newRating, text: newComment || null });
                                                            if (userReview) {
                                                                setComments(comments.map(c => c.id === res.data.id ? res.data : c));
                                                            } else {
                                                                setComments([res.data, ...comments]);
                                                            }
                                                            setNewRating(0);
                                                            setNewComment('');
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
                                        const canDelete = tgUser && c.telegram_id === tgUser.id;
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
                                                                    setPost(prev => ({ ...prev, comment_count: Math.max(0, (prev.comment_count || 0) - 1) }));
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

                        {/* More From Seller */}
                        {morePosts.length > 0 && (
                            <div className="mt-8 animate-in fade-in slide-in-from-bottom-4">
                                <h3 className="font-bold text-lg text-gray-800 dark:text-gray-100 mb-3">More from this Seller</h3>
                                <div className="flex gap-3 overflow-x-auto pb-4 -mx-4 px-4 scrollbar-hide">
                                    {morePosts.map(p => (
                                        <div key={p.id} className="w-36 flex-shrink-0">
                                            <ProductCard post={p} />
                                        </div>
                                    ))}
                                </div>
                            </div>
                        )}

                        {/* Similar Listings */}
                        {similarPosts.length > 0 && (
                            <div className="mt-8 mb-4 animate-in fade-in slide-in-from-bottom-4">
                                <h3 className="font-bold text-lg text-gray-800 dark:text-gray-100 mb-3">Similar Listings</h3>
                                <div className="flex gap-3 overflow-x-auto pb-4 -mx-4 px-4 scrollbar-hide">
                                    {similarPosts.map(p => (
                                        <div key={p.id} className="w-36 flex-shrink-0">
                                            <ProductCard post={p} />
                                        </div>
                                    ))}
                                </div>
                            </div>
                        )}
                    </>
                )}
            </div>

            {/* Fixed Bottom Action Bar */}
            {!isEditing && (
                <div className="fixed bottom-16 left-0 right-0 bg-white dark:bg-zinc-900 border-t border-gray-200 dark:border-zinc-800 px-4 pt-3 pb-3 space-y-2">
                    {/* Contact Buttons */}
                    <div className="flex gap-2">
                        {post.contact_info ? (
                            <a
                                href={`https://t.me/${post.contact_info.replace('@', '').replace('https://t.me/', '')}`}
                                target="_blank"
                                className="flex-1 block text-center btn btn-primary py-3 text-base font-bold bg-blue-500 hover:bg-blue-600 rounded-xl text-white"
                            >
                                💬 Chat
                            </a>
                        ) : post.phone && (
                            <a
                                href={`sms:${post.phone}`}
                                className="flex-1 block text-center btn btn-primary py-3 text-base font-bold bg-purple-500 hover:bg-purple-600 rounded-xl text-white"
                            >
                                💬 SMS
                            </a>
                        )}
                        {post.phone && (
                            <a
                                href={`tel:${post.phone}`}
                                className="flex-1 block text-center btn btn-primary py-3 text-base font-bold bg-green-500 hover:bg-green-600 rounded-xl text-white"
                            >
                                📞 Call
                            </a>
                        )}
                    </div>
                </div>
            )}
        </div>
    );
};

export default ProductDetail;
