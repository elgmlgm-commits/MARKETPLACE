
import React, { useState, useEffect, useCallback, useRef } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import api from '../lib/api';
import ProductCard from '../components/ProductCard';
import { ArrowLeft, Heart, RefreshCw } from 'lucide-react';

const Favorites = () => {
    const navigate = useNavigate();
    const location = useLocation();
    const [posts, setPosts] = useState([]);
    const [loading, setLoading] = useState(true);
    const [refreshing, setRefreshing] = useState(false);
    const [debugLog, setDebugLog] = useState([]);
    const [showDebug, setShowDebug] = useState(false);
    const mountTime = useRef(Date.now());

    const addLog = useCallback((msg) => {
        const elapsed = ((Date.now() - mountTime.current) / 1000).toFixed(1);
        setDebugLog(prev => [`[${elapsed}s] ${msg}`, ...prev].slice(0, 20));
    }, []);

    const fetchFavorites = useCallback(async (showLoading = true) => {
        if (showLoading) setLoading(true);
        addLog(`Fetching favorites...`);
        try {
            const response = await api.get('/posts/favorites');
            setPosts(response.data);
            addLog(`Got ${response.data.length} favorites`);
        } catch (error) {
            console.error("Failed to fetch favorites", error);
            addLog(`Fetch error: ${error.message}`);
        } finally {
            setLoading(false);
            setRefreshing(false);
        }
    }, [addLog]);

    // Fetch on mount and on navigation (location.key changes on every navigation)
    useEffect(() => {
        addLog(`Mount/nav - key: ${location.key}, search: ${location.search}`);
        fetchFavorites();
    }, [location.key, location.search, fetchFavorites, addLog]);

    // Re-fetch when user switches back to the app
    useEffect(() => {
        const onVisibility = () => {
            addLog(`visibilitychange: ${document.visibilityState}`);
            if (document.visibilityState === 'visible') {
                fetchFavorites(false);
            }
        };
        const onFocus = () => {
            addLog('focus event');
            fetchFavorites(false);
        };
        const onPageShow = () => {
            addLog('pageshow event');
            fetchFavorites(false);
        };
        const onActivated = () => {
            addLog('Telegram activated event');
            fetchFavorites(false);
        };

        document.addEventListener('visibilitychange', onVisibility);
        window.addEventListener('focus', onFocus);
        window.addEventListener('pageshow', onPageShow);

        try {
            window.Telegram?.WebApp?.onEvent?.('activated', onActivated);
            addLog(`Telegram WebApp version: ${window.Telegram?.WebApp?.version || 'N/A'}`);
        } catch {}

        return () => {
            document.removeEventListener('visibilitychange', onVisibility);
            window.removeEventListener('focus', onFocus);
            window.removeEventListener('pageshow', onPageShow);
            try {
                window.Telegram?.WebApp?.offEvent?.('activated', onActivated);
            } catch {}
        };
    }, [fetchFavorites, addLog]);

    const handleRefresh = () => {
        setRefreshing(true);
        addLog('Manual refresh');
        fetchFavorites(false);
    };

    const handleFavoriteToggle = (postId, isFavorited) => {
        if (!isFavorited) {
            setPosts(prev => prev.filter(p => p.id !== postId));
        }
    };

    return (
        <div className="pb-20 pt-4 px-4 min-h-screen bg-gray-50 dark:bg-zinc-900 text-gray-900 dark:text-white">
            <div className="flex items-center gap-3 mb-6">
                <button onClick={() => navigate(-1)} className="p-2 -ml-2 rounded-full hover:bg-gray-200 dark:hover:bg-zinc-800">
                    <ArrowLeft size={24} />
                </button>
                <h1 className="text-2xl font-bold flex items-center gap-2 flex-1">
                    <Heart className="text-red-500 fill-current" />
                    My Favorites
                </h1>
                <button onClick={() => setShowDebug(!showDebug)} className="p-1 rounded text-[10px] bg-gray-200 dark:bg-zinc-700 px-2">
                    DBG
                </button>
                <button onClick={handleRefresh} disabled={refreshing} className="p-2 rounded-full hover:bg-gray-200 dark:hover:bg-zinc-800">
                    <RefreshCw size={20} className={refreshing ? 'animate-spin' : ''} />
                </button>
            </div>

            {/* Debug Panel */}
            {showDebug && (
                <div className="mb-4 p-3 bg-black text-green-400 rounded-xl text-[10px] font-mono max-h-40 overflow-y-auto">
                    <div className="font-bold mb-1 text-white">Event Log ({posts.length} favorites loaded)</div>
                    {debugLog.length === 0 ? (
                        <div>No events yet. Switch to bot, add favorite, switch back.</div>
                    ) : (
                        debugLog.map((log, i) => <div key={i}>{log}</div>)
                    )}
                </div>
            )}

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
                        <ProductCard key={post.id} post={post} onFavoriteToggle={handleFavoriteToggle} />
                    ))}
                </div>
            )}
        </div>
    );
};

export default Favorites;
