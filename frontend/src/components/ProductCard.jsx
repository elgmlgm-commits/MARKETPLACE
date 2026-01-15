import React from 'react';
import { Link } from 'react-router-dom';

import { API_URL } from '../lib/api';

const ProductCard = ({ post }) => {
    const BACKEND_URL = "https://marketplace-90bl.onrender.com";
    let imageUrl = post.images && post.images.length > 0 ? post.images[0] : null;

    if (imageUrl && !imageUrl.startsWith('http')) {
        imageUrl = `${BACKEND_URL}${imageUrl}`;
    }

    return (
        <Link to={`/product/${post.id}`} className="card block hover:no-underline p-0 overflow-hidden group">
            <div className="aspect-square bg-gray-200 dark:bg-zinc-800 relative">
                {imageUrl ? (
                    <img src={imageUrl} alt={post.title} className="w-full h-full object-cover group-hover:scale-105 transition-transform" />
                ) : (
                    <div className="flex items-center justify-center h-full text-gray-400">No Image</div>
                )}
                {/* DEBUG: Show URL */}
                <div className="absolute bottom-0 left-0 bg-white/80 text-[10px] p-1 truncate w-full">
                    {imageUrl}
                </div>
                <div className="absolute top-2 right-2 bg-black/50 text-white text-xs px-2 py-1 rounded-full backdrop-blur-sm">
                    {post.category?.name}
                </div>
            </div>
            <div className="p-3">
                <h3 className="font-semibold truncate">{post.title}</h3>
                <p className="text-blue-600 dark:text-blue-400 font-bold mt-1">{post.price} ETB</p>
            </div>
        </Link>
    );
};

export default ProductCard;
