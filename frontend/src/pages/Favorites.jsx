
import React, { useState, useEffect, useCallback, useRef } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import api from '../lib/api';
import ProductCard from '../components/ProductCard';
import { ArrowLeft, Heart } from 'lucide-react';

const Favorites = () => {
    const navigate = useNavigate();
    const location = useLocation();
    const [posts, setPosts] = useState([]);
    const [loading, setLoading] = useState(true);
    const lastFetchRef = useRef(0);

    const fetchFavorites = useCallback(async (showLoading = true) => {
        // Throttle: don't re-fetch if last fetch was less than 2 seconds ago
        const now = Date.now();
        if (now - lastFetchRef.current < 2000) return;
        lastFetchRef.current = now;

        if (showLoading) setLoading(true);
        try {
            const response = await api.get('/posts/favorites');
            setPosts(response.data);
        } catch (error) {
            console.error("Failed to fetch favorites", error);
        } finally {
            setLoading(false);
        }
    }, []);

    // Re-fetch every time the user navigates to this page
    useEffect(() => {
        fetchFavorites();
    }, [location.key, fetchFavorites]);

    // Re-fetch when user returns to the app (covers bot interactions, tab switches, etc.)
    useEffect(() => {
        const handleVisibility = () => {
            if (document.visibilityState === 'visible') {
                fetchFavorites(false);
            }
        };
        const handleFocus = () => fetchFavorites(false);

        document.addEventListener('visibilitychange', handleVisibility);
        window.addEventListener('focus', handleFocus);

        // Telegram WebApp activated event (newer Telegram clients)
        try {
            window.Telegram?.WebApp?.onEvent?.('activated', handleFocus);
        } catch {}

        return () => {
            document.removeEventListener('visibilitychange', handleVisibility);
            window.removeEventListener('focus', handleFocus);
            try {
                window.Telegram?.WebApp?.offEvent?.('activated', handleFocus);
            } catch {}
        };
    }, [fetchFavorites]);

    return (
        <div className="pb-20 pt-4 px-4 min-h-screen bg-gray-50 dark:bg-zinc-900 text-gray-900 dark:text-white">
            <div className="flex items-center gap-3 mb-6">
                <button onClick={() => navigate(-1)} className="p-2 -ml-2 rounded-full hover:bg-gray-200 dark:hover:bg-zinc-800">
                    <ArrowLeft size={24} />
                </button>
                <h1 className="text-2xl font-bold flex items-center gap-2">
                    <Heart className="text-red-500 fill-current" />
                    My Favorites
                </h1>
            </div>

            {loading ? (
                <div className="grid grid-cols-2 gap-4">
                    {[1, 2, 3, 4].map(i => (
                        <div key={i} className="aspect-square bg-gray-200 dark:bg-zinc-800 animate-pulse rounded-xl" />
                    ))}
                </div>
            ) : posts.length === 0 ? (
                <div className="flex flex-col items-center justify-center py-20 text-center text-gray-500">
                    <Heart size={64} className="mb-4 text-gray-300 dark:text-zinc-700" />
                    <p className="text-lg font-medium">No favorites yet</p>
                    <p className="text-sm">Items you like will appear here.</p>
                </div>
            ) : (
                <div className="grid grid-cols-2 gap-4">
                    {posts.map(post => (
                        <ProductCard key={post.id} post={post} />
                    ))}
                </div>
            )}
        </div>
    );
};

export default Favorites;
