import React, { useEffect, useState, useCallback, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import api from '../lib/api';
import ProductCard from '../components/ProductCard';

import { Search, SlidersHorizontal, X, RefreshCw } from 'lucide-react';

const Home = () => {
    const navigate = useNavigate();
    const [categories, setCategories] = useState([]);
    const [posts, setPosts] = useState([]);
    const [selectedCategory, setSelectedCategory] = useState(null);
    const [loading, setLoading] = useState(true);
    const [debugLog, setDebugLog] = useState([]);
    const [showDebug, setShowDebug] = useState(false);
    const mountTime = useRef(Date.now());

    const addLog = useCallback((msg) => {
        const elapsed = ((Date.now() - mountTime.current) / 1000).toFixed(1);
        setDebugLog(prev => [`[${elapsed}s] ${msg}`, ...prev].slice(0, 20));
    }, []);

    // Search & Filter State
    const [searchQuery, setSearchQuery] = useState("");
    const [debouncedSearch, setDebouncedSearch] = useState("");
    const [showFilters, setShowFilters] = useState(false);
    const [priceRange, setPriceRange] = useState({ min: "", max: "" });
    const [dateFilter, setDateFilter] = useState("all"); // all, today, week, month

    // Debounce Logic
    useEffect(() => {
        const handler = setTimeout(() => {
            setDebouncedSearch(searchQuery);
        }, 500); // 500ms debounce
        return () => clearTimeout(handler);
    }, [searchQuery]);

    const getDateFrom = () => {
        const now = new Date();
        if (dateFilter === 'today') {
            now.setHours(0, 0, 0, 0);
            return now.toISOString();
        } else if (dateFilter === 'week') {
            now.setDate(now.getDate() - 7);
            return now.toISOString();
        } else if (dateFilter === 'month') {
            now.setMonth(now.getMonth() - 1);
            return now.toISOString();
        }
        return null;
    };

    const [refreshing, setRefreshing] = useState(false);

    const fetchData = useCallback(async (showLoading = true) => {
        if (showLoading) setLoading(true);
        addLog('Fetching posts...');
        try {
            // Build params
            const params = {};
            if (selectedCategory) params.category_id = selectedCategory;
            if (debouncedSearch) params.search = debouncedSearch;
            if (priceRange.min) params.min_price = priceRange.min;
            if (priceRange.max) params.max_price = priceRange.max;
            const df = getDateFrom();
            if (df) params.date_from = df;

            // Fetch Categories only once if empty
            if (categories.length === 0) {
                const catRes = await api.get('/posts/categories');
                setCategories(catRes.data);
            }

            const postRes = await api.get('/posts/', { params });
            const favCount = postRes.data.filter(p => p.is_favorited).length;
            addLog(`Got ${postRes.data.length} posts, ${favCount} favorited`);
            setPosts(postRes.data);
        } catch (error) {
            console.error("Error fetching data", error);
            addLog(`Fetch error: ${error.message}`);
        } finally {
            setLoading(false);
            setRefreshing(false);
        }
    }, [selectedCategory, debouncedSearch, priceRange.min, priceRange.max, dateFilter, addLog]);

    // Fetch data on filter/search changes
    useEffect(() => {
        fetchData();
    }, [fetchData]);

    // Re-fetch when user switches back to the app (e.g. after using the bot)
    useEffect(() => {
        const onVisibility = () => {
            addLog(`visibilitychange: ${document.visibilityState}`);
            if (document.visibilityState === 'visible') {
                fetchData(false);
            }
        };
        const onFocus = () => {
            addLog('focus event');
            fetchData(false);
        };

        document.addEventListener('visibilitychange', onVisibility);
        window.addEventListener('focus', onFocus);
        window.addEventListener('pageshow', () => { addLog('pageshow'); fetchData(false); });

        try {
            window.Telegram?.WebApp?.onEvent?.('activated', () => { addLog('Telegram activated'); fetchData(false); });
        } catch {}

        return () => {
            document.removeEventListener('visibilitychange', onVisibility);
            window.removeEventListener('focus', onFocus);
            try {
                window.Telegram?.WebApp?.offEvent?.('activated', onFocus);
            } catch {}
        };
    }, [fetchData, addLog]);

    const handleRefresh = () => {
        setRefreshing(true);
        fetchData(false);
    };

    return (
        <div className="p-4 max-w-lg mx-auto">
            <header className="sticky top-0 z-50 mb-4 flex items-center justify-between bg-white/90 dark:bg-black/90 backdrop-blur-md py-3 -mx-4 px-4 shadow-sm border-b dark:border-zinc-800 transition-all">
                <button onClick={() => setShowDebug(!showDebug)} className="p-1 rounded text-[10px] bg-gray-200 dark:bg-zinc-700 px-2">
                    DBG
                </button>
                <img src="/logo.jpeg" alt="Shoptera Logo" className="h-12 w-auto" />
                <button onClick={handleRefresh} disabled={refreshing} className="p-2 rounded-full hover:bg-gray-200 dark:hover:bg-zinc-800">
                    <RefreshCw size={18} className={refreshing ? 'animate-spin' : ''} />
                </button>
            </header>

            {/* Debug Panel */}
            {showDebug && (
                <div className="mb-4 p-3 bg-black text-green-400 rounded-xl text-[10px] font-mono max-h-40 overflow-y-auto">
                    <div className="font-bold mb-1 text-white">Home Event Log ({posts.filter(p => p.is_favorited).length}/{posts.length} favorited)</div>
                    {debugLog.map((log, i) => <div key={i}>{log}</div>)}
                </div>
            )}

            {/* Search Bar */}
            <div className="relative">
                <input
                    type="text"
                    placeholder="Search items..."
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    className="w-full pl-10 pr-10 py-3 bg-gray-100 dark:bg-zinc-800 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500 transition-all"
                />
                <Search className="absolute left-3 top-3.5 text-gray-400" size={20} />

                <button
                    onClick={() => setShowFilters(!showFilters)}
                    className={`absolute right-3 top-3 p-1 rounded-md transition-colors ${showFilters ? 'bg-blue-100 text-blue-600' : 'text-gray-400 hover:bg-gray-200'}`}
                >
                    <SlidersHorizontal size={18} />
                </button>
            </div>

            {/* Filters Panel */}
            {showFilters && (
                <div className="mt-3 p-4 bg-gray-50 dark:bg-zinc-800/50 rounded-xl border border-gray-100 dark:border-zinc-700 space-y-3 animate-in fade-in slide-in-from-top-2">
                    <div className="flex justify-between items-center">
                        <span className="text-sm font-semibold text-gray-700 dark:text-gray-300">Price Range (ETB)</span>
                    </div>
                    <div className="flex gap-3">
                        <input
                            type="number"
                            placeholder="Min"
                            value={priceRange.min}
                            onChange={(e) => setPriceRange({ ...priceRange, min: e.target.value })}
                            className="w-1/2 p-2 bg-white dark:bg-zinc-800 border rounded-lg text-sm"
                        />
                        <input
                            type="number"
                            placeholder="Max"
                            value={priceRange.max}
                            onChange={(e) => setPriceRange({ ...priceRange, max: e.target.value })}
                            className="w-1/2 p-2 bg-white dark:bg-zinc-800 border rounded-lg text-sm"
                        />
                    </div>

                    <div className="pt-2">
                        <span className="text-sm font-semibold text-gray-700 dark:text-gray-300">Listed Date</span>
                        <div className="flex gap-2 mt-2">
                            {[
                                { value: 'all', label: 'All Time' },
                                { value: 'today', label: 'Today' },
                                { value: 'week', label: 'This Week' },
                                { value: 'month', label: 'This Month' },
                            ].map(opt => (
                                <button
                                    key={opt.value}
                                    type="button"
                                    onClick={() => setDateFilter(opt.value)}
                                    className={`px-3 py-1.5 rounded-full text-xs font-medium ${
                                        dateFilter === opt.value
                                            ? 'bg-blue-600 text-white'
                                            : 'bg-white dark:bg-zinc-800 text-gray-600 dark:text-gray-300 border'
                                    }`}
                                >
                                    {opt.label}
                                </button>
                            ))}
                        </div>
                    </div>
                </div>
            )}


            {/* Categories */}
            <div className="flex gap-2 overflow-x-auto pb-4 scrollbar-hide">
                <button
                    onClick={() => setSelectedCategory(null)}
                    className={`whitespace-nowrap px-4 py-2 rounded-full text-sm font-medium transition-colors ${!selectedCategory ? 'bg-blue-600 text-white' : 'bg-gray-200 dark:bg-zinc-800'}`}
                >
                    All Items
                </button>
                {categories.map(cat => (
                    <button
                        key={cat.id}
                        onClick={() => setSelectedCategory(cat.id)}
                        className={`whitespace-nowrap px-4 py-2 rounded-full text-sm font-medium transition-colors ${selectedCategory === cat.id ? 'bg-blue-600 text-white' : 'bg-gray-200 dark:bg-zinc-800'}`}
                    >
                        {cat.name}
                    </button>
                ))}
            </div>

            {/* Product Grid */}
            {
                loading ? (
                    <div className="grid grid-cols-2 gap-4 mt-2">
                        {[1, 2, 3, 4].map(i => (
                            <div key={i} className="aspect-[3/4] bg-gray-200 dark:bg-zinc-800 rounded-xl animate-pulse" />
                        ))}
                    </div>
                ) : (
                    <div className="grid grid-cols-2 gap-4 mt-2">
                        {posts.map(post => (
                            <ProductCard key={post.id} post={post} />
                        ))}
                    </div>
                )
            }

            {
                posts.length === 0 && !loading && (
                    <div className="text-center py-10 text-gray-500">
                        No items found matching your filters.
                    </div>
                )
            }


        </div >
    );
};

export default Home;
