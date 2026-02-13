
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

    const addLog = useCallback((msg) => {
        setDebugLog(prev => [...prev.slice(-9), `${new Date().toLocaleTimeString()}: ${msg}`]);
    }, []);

    const fetchFavorites = useCallback(async (showLoading = true, source = 'unknown') => {
        addLog(`Fetching... (${source})`);
        if (showLoading) setLoading(true);
        try {
            const response = await api.get('/posts/favorites');
            setPosts(response.data);
            addLog(`Got ${response.data.length} items`);
        } catch (error) {
            console.error("Failed to fetch favorites", error);
            addLog(`Error: ${error.message}`);
        } finally {
            setLoading(false);
            setRefreshing(false);
        }
    }, [addLog]);

    // Fetch on mount and on navigation
    useEffect(() => {
        fetchFavorites(true, 'mount/nav');
    }, [location.key, fetchFavorites]);

    // Debug: Listen to ALL possible events
    useEffect(() => {
        const onVisibility = () => {
            addLog(`visibilitychange: ${document.visibilityState}`);
            if (document.visibilityState === 'visible') {
                fetchFavorites(false, 'visibilitychange');
            }
        };
        const onFocus = () => {
            addLog('window.focus fired');
            fetchFavorites(false, 'focus');
        };
        const onPageShow = (e) => {
            addLog(`pageshow (persisted=${e.persisted})`);
            fetchFavorites(false, 'pageshow');
        };
        const onResume = () => {
            addLog('resume fired');
            fetchFavorites(false, 'resume');
        };

        document.addEventListener('visibilitychange', onVisibility);
        window.addEventListener('focus', onFocus);
        window.addEventListener('pageshow', onPageShow);
        document.addEventListener('resume', onResume);

        // Telegram WebApp events
        try {
            const tg = window.Telegram?.WebApp;
            if (tg?.onEvent) {
                const onActivated = () => {
                    addLog('TG activated fired');
                    fetchFavorites(false, 'tg-activated');
                };
                const onViewport = () => {
                    addLog('TG viewportChanged fired');
                };
                tg.onEvent('activated', onActivated);
                tg.onEvent('viewportChanged', onViewport);
                addLog(`TG WebApp v${tg.version || '?'} detected`);
            } else {
                addLog('No TG WebApp.onEvent');
            }
        } catch (e) {
            addLog(`TG event error: ${e.message}`);
        }

        return () => {
            document.removeEventListener('visibilitychange', onVisibility);
            window.removeEventListener('focus', onFocus);
            window.removeEventListener('pageshow', onPageShow);
            document.removeEventListener('resume', onResume);
        };
    }, [fetchFavorites, addLog]);

    const handleRefresh = () => {
        addLog('Refresh button tapped');
        setRefreshing(true);
        fetchFavorites(false, 'button');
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
                <button onClick={handleRefresh} disabled={refreshing} className="p-2 rounded-full hover:bg-gray-200 dark:hover:bg-zinc-800">
                    <RefreshCw size={20} className={refreshing ? 'animate-spin' : ''} />
                </button>
            </div>

            {/* DEBUG PANEL - Remove after debugging */}
            <div className="mb-4 p-3 bg-yellow-50 dark:bg-yellow-900/30 border border-yellow-300 dark:border-yellow-700 rounded-lg text-xs font-mono">
                <div className="font-bold mb-1 text-yellow-800 dark:text-yellow-300">Debug Log ({posts.length} favorites):</div>
                {debugLog.length === 0 ? (
                    <div className="text-yellow-600">No events yet...</div>
                ) : (
                    debugLog.map((log, i) => (
                        <div key={i} className="text-yellow-700 dark:text-yellow-400">{log}</div>
                    ))
                )}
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
