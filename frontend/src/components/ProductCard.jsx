import { Link } from 'react-router-dom';
import { Heart, Star } from 'lucide-react';
import { useState, useEffect } from 'react';
import api from '../lib/api';

const ProductCard = ({ post, onFavoriteToggle }) => {
    const BACKEND_URL = "https://marketplace-90bl.onrender.com";
    let imageUrl = post.images && post.images.length > 0 ? post.images[0] : null;

    if (imageUrl && !imageUrl.startsWith('http')) {
        if (imageUrl.startsWith('/')) {
            imageUrl = `${BACKEND_URL}${imageUrl}`;
        } else {
            // Telegram file_id — route through proxy
            imageUrl = `${BACKEND_URL}/proxy/image/${imageUrl}`;
        }
    }

    const [liked, setLiked] = useState(post.is_favorited || false);

    // Sync liked state when server data changes (e.g. after re-fetch)
    useEffect(() => {
        setLiked(post.is_favorited || false);
    }, [post.is_favorited]);

    const toggleLike = async (e) => {
        e.preventDefault();
        e.stopPropagation();
        setLiked(!liked);
        try {
            await api.post(`/posts/${post.id}/favorite`);
            if (onFavoriteToggle) onFavoriteToggle(post.id, !liked);
        } catch (err) {
            console.error("Fav error", err);
            setLiked(!liked); // revert
        }
    };

    return (
        <Link to={`/product/${post.id}`} className="card block hover:no-underline p-0 overflow-hidden group relative">
            <div className="aspect-square bg-gray-200 dark:bg-zinc-800 relative">
                {imageUrl ? (
                    <img src={imageUrl} alt={post.title} className="w-full h-full object-cover group-hover:scale-105 transition-transform" loading="lazy" />
                ) : (
                    <div className="flex items-center justify-center h-full text-gray-400">No Image</div>
                )}
                <div className="absolute bottom-2 right-2 max-w-[70%] truncate bg-black/50 text-white text-xs px-2 py-1 rounded-full backdrop-blur-sm">
                    {post.category?.name}
                </div>
            </div>
            <button
                onClick={toggleLike}
                className={`absolute top-2 left-2 p-2 rounded-full backdrop-blur-md transition-colors ${liked ? 'bg-red-500 text-white' : 'bg-white/50 text-gray-700 hover:bg-white'}`}
            >
                <Heart size={16} fill={liked ? "currentColor" : "none"} />
            </button>
            <div className="p-3">
                <h3 className="font-semibold truncate">{post.title}</h3>
                <div className="flex items-center justify-between mt-1">
                    <div className="flex items-center gap-1.5">
                        <p className="text-blue-600 dark:text-blue-400 font-bold">{post.price} ETB</p>
                        {post.is_negotiable && (
                            <span className="px-1.5 py-0.5 bg-green-100 dark:bg-green-900/30 text-green-700 dark:text-green-400 text-[10px] font-medium rounded">
                                Negotiable
                            </span>
                        )}
                    </div>
                    {post.average_rating > 0 && (
                        <div className="flex items-center gap-0.5 text-xs text-gray-500">
                            <Star size={12} className="text-yellow-500 fill-yellow-500" />
                            <span>{post.average_rating}</span>
                        </div>
                    )}
                </div>
            </div>
        </Link>
    );
};

export default ProductCard;
