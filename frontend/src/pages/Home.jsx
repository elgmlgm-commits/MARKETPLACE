import React, { useEffect, useState, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import api from '../lib/api';
import ProductCard from '../components/ProductCard';

import { Search, SlidersHorizontal, RefreshCw, ChevronDown } from 'lucide-react';

const Home = () => {
    const navigate = useNavigate();
    const [groupedCategories, setGroupedCategories] = useState([]);
    const [posts, setPosts] = useState([]);
    const [selectedCategory, setSelectedCategory] = useState(null);
    const [expandedGroup, setExpandedGroup] = useState(null);
    const [loading, setLoading] = useState(true);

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
        }, 500);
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
        try {
            // Build params
            const params = {};
            if (selectedCategory) params.category_id = selectedCategory;
            if (debouncedSearch) params.search = debouncedSearch;
            if (priceRange.min) params.min_price = priceRange.min;
            if (priceRange.max) params.max_price = priceRange.max;
            const df = getDateFrom();
            if (df) params.date_from = df;

            // Fetch grouped categories only once
            if (groupedCategories.length === 0) {
                try {
                    const catRes = await api.get('/posts/categories/grouped');
                    setGroupedCategories(catRes.data);
                } catch {
                    // Fallback to flat categories if grouped endpoint doesn't exist yet
                    const catRes = await api.get('/posts/categories');
                    setGroupedCategories(catRes.data.map(c => ({ ...c, children: [] })));
                }
            }

            const postRes = await api.get('/posts/', { params });
            setPosts(postRes.data);
        } catch (error) {
            console.error("Error fetching data", error);
        } finally {
            setLoading(false);
            setRefreshing(false);
        }
    }, [selectedCategory, debouncedSearch, priceRange.min, priceRange.max, dateFilter]);

    // Fetch data on filter/search changes
    useEffect(() => {
        fetchData();
    }, [fetchData]);

    // Re-fetch when user switches back to the app
    useEffect(() => {
        const onVisibility = () => {
            if (document.visibilityState === 'visible') {
                fetchData(false);
            }
        };
        const onFocus = () => fetchData(false);
        const onPageShow = () => fetchData(false);
        const onActivated = () => fetchData(false);

        document.addEventListener('visibilitychange', onVisibility);
        window.addEventListener('focus', onFocus);
        window.addEventListener('pageshow', onPageShow);

        try {
            window.Telegram?.WebApp?.onEvent?.('activated', onActivated);
        } catch {}

        return () => {
            document.removeEventListener('visibilitychange', onVisibility);
            window.removeEventListener('focus', onFocus);
            window.removeEventListener('pageshow', onPageShow);
            try {
                window.Telegram?.WebApp?.offEvent?.('activated', onActivated);
            } catch {}
        };
    }, [fetchData]);

    const handleRefresh = () => {
        setRefreshing(true);
        fetchData(false);
    };

    const handleCategoryClick = (cat) => {
        if (cat.children && cat.children.length > 0) {
            // Toggle expand/collapse for parent with children
            setExpandedGroup(expandedGroup === cat.id ? null : cat.id);
        } else {
            // Leaf category or parent without children — filter directly
            setSelectedCategory(selectedCategory === cat.id ? null : cat.id);
            setExpandedGroup(null);
        }
    };

    const handleSubcategoryClick = (childId) => {
        setSelectedCategory(selectedCategory === childId ? null : childId);
    };

    return (
        <div className="p-4 max-w-lg mx-auto">
            <header className="sticky top-0 z-50 mb-4 flex items-center justify-between bg-white/90 dark:bg-black/90 backdrop-blur-md py-3 -mx-4 px-4 shadow-sm border-b dark:border-zinc-800 transition-all">
                <img src="/logo.jpeg" alt="Shoptera Logo" className="h-12 w-auto" />
                <button onClick={handleRefresh} disabled={refreshing} className="p-2 rounded-full hover:bg-gray-200 dark:hover:bg-zinc-800">
                    <RefreshCw size={18} className={refreshing ? 'animate-spin' : ''} />
                </button>
            </header>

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
            <div className="mt-3 mb-4">
                {/* Parent category pills */}
                <div className="flex gap-2 overflow-x-auto pb-2 scrollbar-hide">
                    <button
                        onClick={() => { setSelectedCategory(null); setExpandedGroup(null); }}
                        className={`whitespace-nowrap px-4 py-2 rounded-full text-sm font-medium transition-colors ${!selectedCategory && !expandedGroup ? 'bg-blue-600 text-white' : 'bg-gray-200 dark:bg-zinc-800'}`}
                    >
                        All Items
                    </button>
                    {groupedCategories.map(cat => {
                        const isExpanded = expandedGroup === cat.id;
                        const isSelected = selectedCategory === cat.id;
                        const hasChildSelected = cat.children?.some(c => c.id === selectedCategory);

                        return (
                            <button
                                key={cat.id}
                                onClick={() => handleCategoryClick(cat)}
                                className={`whitespace-nowrap px-4 py-2 rounded-full text-sm font-medium transition-colors flex items-center gap-1 ${
                                    isSelected || isExpanded || hasChildSelected
                                        ? 'bg-blue-600 text-white'
                                        : 'bg-gray-200 dark:bg-zinc-800'
                                }`}
                            >
                                {cat.emoji && <span>{cat.emoji}</span>}
                                {cat.name}
                                {cat.children?.length > 0 && (
                                    <ChevronDown size={14} className={`transition-transform ${isExpanded ? 'rotate-180' : ''}`} />
                                )}
                            </button>
                        );
                    })}
                </div>

                {/* Subcategory pills (shown when a parent is expanded) */}
                {expandedGroup && (() => {
                    const parent = groupedCategories.find(c => c.id === expandedGroup);
                    if (!parent?.children?.length) return null;
                    return (
                        <div className="flex gap-2 overflow-x-auto pt-2 pb-1 pl-2 scrollbar-hide">
                            <button
                                onClick={() => { setSelectedCategory(expandedGroup); }}
                                className={`whitespace-nowrap px-3 py-1.5 rounded-full text-xs font-medium transition-colors ${
                                    selectedCategory === expandedGroup
                                        ? 'bg-blue-500 text-white'
                                        : 'bg-blue-50 text-blue-700 dark:bg-zinc-700 dark:text-blue-300 border border-blue-200 dark:border-zinc-600'
                                }`}
                            >
                                All {parent.name}
                            </button>
                            {parent.children.map(child => (
                                <button
                                    key={child.id}
                                    onClick={() => handleSubcategoryClick(child.id)}
                                    className={`whitespace-nowrap px-3 py-1.5 rounded-full text-xs font-medium transition-colors ${
                                        selectedCategory === child.id
                                            ? 'bg-blue-500 text-white'
                                            : 'bg-blue-50 text-blue-700 dark:bg-zinc-700 dark:text-blue-300 border border-blue-200 dark:border-zinc-600'
                                    }`}
                                >
                                    {child.name}
                                </button>
                            ))}
                        </div>
                    );
                })()}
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

        </div>
    );
};

export default Home;
