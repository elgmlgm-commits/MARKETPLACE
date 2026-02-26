import React, { useEffect, useState, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import api from '../lib/api';
import ProductCard from '../components/ProductCard';

import { Search, SlidersHorizontal, X, Grid3X3, Star, ChevronDown, ChevronRight, ArrowDownUp, TrendingDown, TrendingUp, Clock } from 'lucide-react';

const SORT_OPTIONS = [
    { value: 'newest',     label: 'Newest',        icon: Clock },
    { value: 'price_asc',  label: 'Price: Low–High', icon: TrendingUp },
    { value: 'price_desc', label: 'Price: High–Low', icon: TrendingDown },
];

const DATE_OPTIONS = [
    { value: 'all',   label: 'Any time' },
    { value: 'today', label: 'Today' },
    { value: 'week',  label: 'This week' },
    { value: 'month', label: 'This month' },
];

const Home = () => {
    const navigate = useNavigate();
    const [groupedCategories, setGroupedCategories] = useState([]);
    const [posts, setPosts] = useState([]);
    const [selectedCategory, setSelectedCategory] = useState(null);
    const [expandedGroup, setExpandedGroup] = useState(null);
    const [showCategories, setShowCategories] = useState(false);
    const [loading, setLoading] = useState(true);

    // Search & Filter State
    const [searchQuery, setSearchQuery] = useState('');
    const [debouncedSearch, setDebouncedSearch] = useState('');
    const [showFilters, setShowFilters] = useState(false);

    // Persistent filter values (applied on "Apply")
    const [priceRange, setPriceRange] = useState({ min: '', max: '' });
    const [dateFilter, setDateFilter] = useState('all');
    const [minRating, setMinRating] = useState(0);
    const [sortBy, setSortBy] = useState('newest');

    // Draft values (modified inside the sheet, committed on Apply)
    const [draftPrice, setDraftPrice] = useState({ min: '', max: '' });
    const [draftDate, setDraftDate] = useState('all');
    const [draftRating, setDraftRating] = useState(0);
    const [draftSort, setDraftSort] = useState('newest');

    const [refreshing, setRefreshing] = useState(false);

    // Debounce search
    useEffect(() => {
        const h = setTimeout(() => setDebouncedSearch(searchQuery), 500);
        return () => clearTimeout(h);
    }, [searchQuery]);

    // Open filter sheet → load draft from current values
    const openFilters = () => {
        setDraftPrice({ ...priceRange });
        setDraftDate(dateFilter);
        setDraftRating(minRating);
        setDraftSort(sortBy);
        setShowFilters(true);
    };

    const applyFilters = () => {
        setPriceRange({ ...draftPrice });
        setDateFilter(draftDate);
        setMinRating(draftRating);
        setSortBy(draftSort);
        setShowFilters(false);
    };

    const clearAllFilters = () => {
        setDraftPrice({ min: '', max: '' });
        setDraftDate('all');
        setDraftRating(0);
        setDraftSort('newest');
    };

    const clearAppliedFilters = () => {
        setPriceRange({ min: '', max: '' });
        setDateFilter('all');
        setMinRating(0);
        setSortBy('newest');
        setSelectedCategory(null);
    };

    const getDateFrom = (df) => {
        const now = new Date();
        if (df === 'today') { now.setHours(0, 0, 0, 0); return now.toISOString(); }
        if (df === 'week')  { now.setDate(now.getDate() - 7); return now.toISOString(); }
        if (df === 'month') { now.setMonth(now.getMonth() - 1); return now.toISOString(); }
        return null;
    };

    const fetchData = useCallback(async (showLoading = true) => {
        if (showLoading) setLoading(true);
        try {
            const params = {};
            if (selectedCategory) params.category_id = selectedCategory;
            if (debouncedSearch) params.search = debouncedSearch;
            if (priceRange.min) params.min_price = priceRange.min;
            if (priceRange.max) params.max_price = priceRange.max;
            const df = getDateFrom(dateFilter);
            if (df) params.date_from = df;

            if (groupedCategories.length === 0) {
                try {
                    const catRes = await api.get('/posts/categories/grouped');
                    setGroupedCategories(catRes.data);
                } catch {
                    const catRes = await api.get('/posts/categories');
                    setGroupedCategories(catRes.data.map(c => ({ ...c, children: [] })));
                }
            }

            const postRes = await api.get('/posts/', { params });
            setPosts(postRes.data);
        } catch (error) {
            console.error('Error fetching data', error);
        } finally {
            setLoading(false);
            setRefreshing(false);
        }
    }, [selectedCategory, debouncedSearch, priceRange.min, priceRange.max, dateFilter]);

    useEffect(() => { fetchData(); }, [fetchData]);

    // Re-fetch on tab focus / visibility
    useEffect(() => {
        const onVisibility = () => { if (document.visibilityState === 'visible') fetchData(false); };
        const onFocus = () => fetchData(false);
        const onActivated = () => fetchData(false);
        document.addEventListener('visibilitychange', onVisibility);
        window.addEventListener('focus', onFocus);
        try { window.Telegram?.WebApp?.onEvent?.('activated', onActivated); } catch {}
        return () => {
            document.removeEventListener('visibilitychange', onVisibility);
            window.removeEventListener('focus', onFocus);
            try { window.Telegram?.WebApp?.offEvent?.('activated', onActivated); } catch {}
        };
    }, [fetchData]);

    const handleCategoryClick = (cat) => {
        if (cat.children && cat.children.length > 0) {
            setExpandedGroup(expandedGroup === cat.id ? null : cat.id);
        } else {
            setSelectedCategory(selectedCategory === cat.id ? null : cat.id);
            setExpandedGroup(null);
            setShowCategories(false);
        }
    };

    const handleSubcategoryClick = (childId) => {
        setSelectedCategory(selectedCategory === childId ? null : childId);
        setShowCategories(false);
        setExpandedGroup(null);
    };

    const getSelectedCategoryName = () => {
        if (!selectedCategory) return null;
        for (const cat of groupedCategories) {
            if (cat.id === selectedCategory) return `${cat.emoji || ''} ${cat.name}`;
            const child = cat.children?.find(c => c.id === selectedCategory);
            if (child) return `${cat.emoji || ''} ${child.name}`;
        }
        return null;
    };

    // Apply client-side sort + rating filter
    const visiblePosts = [...posts]
        .filter(p => minRating === 0 || (p.average_rating || 0) >= minRating)
        .sort((a, b) => {
            if (sortBy === 'price_asc')  return (a.price || 0) - (b.price || 0);
            if (sortBy === 'price_desc') return (b.price || 0) - (a.price || 0);
            return new Date(b.created_at || 0) - new Date(a.created_at || 0); // newest
        });

    // Count active non-default filters (for badge)
    const activeFilterCount = [
        priceRange.min || priceRange.max,
        dateFilter !== 'all',
        minRating > 0,
        sortBy !== 'newest',
        selectedCategory != null,
    ].filter(Boolean).length;

    const draftFiltersTouched = [
        draftPrice.min || draftPrice.max,
        draftDate !== 'all',
        draftRating > 0,
        draftSort !== 'newest',
    ].filter(Boolean).length;

    return (
        <div className="p-4 max-w-lg mx-auto">
            {/* Header */}
            <header className="sticky top-0 z-50 mb-4 flex items-center justify-center bg-gradient-to-r from-blue-600 via-blue-500 to-purple-600 backdrop-blur-md py-4 -mx-4 px-4 shadow-lg">
                <img src="/logo.jpeg" alt="Shoptera Logo" className="h-20 w-auto object-contain drop-shadow-lg" />
            </header>

            {/* Search bar + Filter button */}
            <div className="flex gap-2">
                <div className="relative flex-1">
                    <input
                        type="text"
                        placeholder="Search items..."
                        value={searchQuery}
                        onChange={e => setSearchQuery(e.target.value)}
                        className="w-full pl-10 pr-4 py-3 bg-gray-100 dark:bg-zinc-800 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500 transition-all"
                    />
                    <Search className="absolute left-3 top-3.5 text-gray-400" size={20} />
                    {searchQuery && (
                        <button onClick={() => setSearchQuery('')} className="absolute right-3 top-3.5 text-gray-400 hover:text-gray-600">
                            <X size={16} />
                        </button>
                    )}
                </div>

                {/* Filter button */}
                <button
                    onClick={openFilters}
                    className={`relative flex items-center gap-1.5 px-4 py-3 rounded-xl font-medium text-sm transition-all ${
                        activeFilterCount > 0
                            ? 'bg-blue-600 text-white shadow-md'
                            : 'bg-gray-100 dark:bg-zinc-800 text-gray-700 dark:text-gray-300'
                    }`}
                >
                    <SlidersHorizontal size={18} />
                    <span>Filters</span>
                    {activeFilterCount > 0 && (
                        <span className="absolute -top-1.5 -right-1.5 w-5 h-5 bg-red-500 text-white text-[10px] font-bold rounded-full flex items-center justify-center">
                            {activeFilterCount}
                        </span>
                    )}
                </button>
            </div>

            {/* Quick sort chips */}
            <div className="mt-3 flex gap-2 overflow-x-auto scrollbar-hide pb-1">
                {SORT_OPTIONS.map(opt => {
                    const Icon = opt.icon;
                    return (
                        <button
                            key={opt.value}
                            onClick={() => setSortBy(sortBy === opt.value ? 'newest' : opt.value)}
                            className={`flex-shrink-0 flex items-center gap-1.5 px-3.5 py-2 rounded-full text-xs font-semibold border transition-all ${
                                sortBy === opt.value
                                    ? 'bg-blue-600 text-white border-blue-600'
                                    : 'bg-white dark:bg-zinc-800 text-gray-600 dark:text-gray-300 border-gray-200 dark:border-zinc-700 hover:border-blue-400'
                            }`}
                        >
                            <Icon size={13} />
                            {opt.label}
                        </button>
                    );
                })}

                {/* Active filter chips */}
                {selectedCategory && (
                    <div className="flex-shrink-0 flex items-center gap-1 px-3 py-2 bg-blue-50 dark:bg-blue-900/30 text-blue-700 dark:text-blue-300 rounded-full text-xs font-semibold border border-blue-200 dark:border-blue-800">
                        <span>{getSelectedCategoryName()}</span>
                        <button onClick={() => { setSelectedCategory(null); setExpandedGroup(null); }} className="ml-1">
                            <X size={12} />
                        </button>
                    </div>
                )}
                {(priceRange.min || priceRange.max) && (
                    <div className="flex-shrink-0 flex items-center gap-1 px-3 py-2 bg-green-50 dark:bg-green-900/30 text-green-700 dark:text-green-300 rounded-full text-xs font-semibold border border-green-200 dark:border-green-800">
                        <span>{priceRange.min || '0'} – {priceRange.max || '∞'} ETB</span>
                        <button onClick={() => setPriceRange({ min: '', max: '' })} className="ml-1">
                            <X size={12} />
                        </button>
                    </div>
                )}
                {minRating > 0 && (
                    <div className="flex-shrink-0 flex items-center gap-1 px-3 py-2 bg-yellow-50 dark:bg-yellow-900/30 text-yellow-700 dark:text-yellow-300 rounded-full text-xs font-semibold border border-yellow-200 dark:border-yellow-800">
                        <Star size={11} className="fill-current" />
                        <span>{minRating}+ stars</span>
                        <button onClick={() => setMinRating(0)} className="ml-1">
                            <X size={12} />
                        </button>
                    </div>
                )}
                {activeFilterCount > 0 && (
                    <button
                        onClick={clearAppliedFilters}
                        className="flex-shrink-0 flex items-center gap-1 px-3 py-2 rounded-full text-xs font-semibold text-red-500 border border-red-200 dark:border-red-800 hover:bg-red-50 dark:hover:bg-red-900/20 transition-colors"
                    >
                        <X size={12} />
                        Clear all
                    </button>
                )}
            </div>

            {/* Category Bar */}
            <div className="mt-3 mb-4">
                <div className="flex items-center gap-2">
                    <button
                        onClick={() => setShowCategories(!showCategories)}
                        className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-medium transition-all ${
                            showCategories
                                ? 'bg-blue-600 text-white shadow-md'
                                : 'bg-gray-100 dark:bg-zinc-800 text-gray-700 dark:text-gray-300'
                        }`}
                    >
                        <Grid3X3 size={16} />
                        Categories
                        <ChevronDown size={14} className={`transition-transform ${showCategories ? 'rotate-180' : ''}`} />
                    </button>
                </div>

                {/* Category Grid */}
                {showCategories && !expandedGroup && (
                    <div className="mt-3 bg-gray-50 dark:bg-zinc-900 rounded-2xl border border-gray-100 dark:border-zinc-800 overflow-hidden">
                        <div className="grid grid-cols-4 gap-px bg-gray-100 dark:bg-zinc-800">
                            {groupedCategories.map(cat => {
                                const isSelected = selectedCategory === cat.id;
                                const hasChildSelected = cat.children?.some(c => c.id === selectedCategory);
                                return (
                                    <button
                                        key={cat.id}
                                        onClick={() => handleCategoryClick(cat)}
                                        className={`flex flex-col items-center justify-center py-3 px-1 transition-colors ${
                                            isSelected || hasChildSelected
                                                ? 'bg-blue-50 dark:bg-blue-900/30'
                                                : 'bg-white dark:bg-zinc-900 hover:bg-gray-50 dark:hover:bg-zinc-800'
                                        }`}
                                    >
                                        <span className="text-2xl mb-1">{cat.emoji || '📁'}</span>
                                        <span className={`text-[11px] leading-tight text-center font-medium ${
                                            isSelected || hasChildSelected
                                                ? 'text-blue-700 dark:text-blue-300'
                                                : 'text-gray-600 dark:text-gray-400'
                                        }`}>
                                            {cat.name}
                                        </span>
                                    </button>
                                );
                            })}
                        </div>
                    </div>
                )}

                {/* Subcategory view */}
                {expandedGroup && (() => {
                    const parent = groupedCategories.find(c => c.id === expandedGroup);
                    if (!parent?.children?.length) return null;
                    return (
                        <div className="mt-3 bg-white dark:bg-zinc-900 rounded-2xl border border-gray-100 dark:border-zinc-800 px-3 py-3">
                            <div className="flex items-center gap-2 mb-2.5">
                                <button onClick={() => setExpandedGroup(null)} className="p-1 rounded-full hover:bg-gray-100 dark:hover:bg-zinc-800">
                                    <ChevronRight size={16} className="rotate-180 text-gray-500" />
                                </button>
                                <span className="text-lg">{parent.emoji}</span>
                                <span className="text-sm font-semibold text-gray-700 dark:text-gray-300">{parent.name}</span>
                            </div>
                            <div className="flex flex-wrap gap-2">
                                <button
                                    onClick={() => { setSelectedCategory(expandedGroup); setShowCategories(false); setExpandedGroup(null); }}
                                    className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                                        selectedCategory === expandedGroup
                                            ? 'bg-blue-600 text-white'
                                            : 'bg-gray-100 dark:bg-zinc-800 text-gray-600 dark:text-gray-300'
                                    }`}
                                >
                                    All {parent.name}
                                </button>
                                {parent.children.map(child => (
                                    <button
                                        key={child.id}
                                        onClick={() => { handleSubcategoryClick(child.id); setExpandedGroup(null); }}
                                        className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                                            selectedCategory === child.id
                                                ? 'bg-blue-600 text-white'
                                                : 'bg-gray-100 dark:bg-zinc-800 text-gray-600 dark:text-gray-300'
                                        }`}
                                    >
                                        {child.name}
                                    </button>
                                ))}
                            </div>
                        </div>
                    );
                })()}
            </div>

            {/* Product Grid */}
            {loading ? (
                <div className="grid grid-cols-2 gap-4 mt-2">
                    {[1, 2, 3, 4].map(i => (
                        <div key={i} className="aspect-[3/4] bg-gray-200 dark:bg-zinc-800 rounded-xl animate-pulse" />
                    ))}
                </div>
            ) : visiblePosts.length === 0 ? (
                <div className="text-center py-10 text-gray-500">
                    No items found matching your filters.
                </div>
            ) : (
                <div className="grid grid-cols-2 gap-4 mt-2">
                    {visiblePosts.map(post => (
                        <ProductCard key={post.id} post={post} />
                    ))}
                </div>
            )}

            {/* ── Filter Bottom Sheet ── */}
            {showFilters && (
                <>
                    {/* Backdrop */}
                    <div
                        className="fixed inset-0 z-40 bg-black/40"
                        onClick={() => setShowFilters(false)}
                    />

                    {/* Sheet */}
                    <div className="fixed bottom-16 left-0 right-0 z-50 bg-white dark:bg-zinc-900 rounded-t-2xl shadow-2xl max-h-[85vh] flex flex-col">
                        {/* Handle bar */}
                        <div className="flex justify-center pt-3 pb-1">
                            <div className="w-10 h-1 bg-gray-300 dark:bg-zinc-600 rounded-full" />
                        </div>

                        {/* Header */}
                        <div className="flex items-center justify-between px-5 py-3 border-b border-gray-100 dark:border-zinc-800">
                            <h2 className="text-base font-bold text-gray-900 dark:text-white">Filters &amp; Sort</h2>
                            <div className="flex items-center gap-3">
                                {draftFiltersTouched > 0 && (
                                    <button
                                        onClick={clearAllFilters}
                                        className="text-sm font-semibold text-blue-600 dark:text-blue-400"
                                    >
                                        Clear all
                                    </button>
                                )}
                                <button onClick={() => setShowFilters(false)} className="p-1 rounded-full hover:bg-gray-100 dark:hover:bg-zinc-800">
                                    <X size={20} />
                                </button>
                            </div>
                        </div>

                        {/* Scrollable content */}
                        <div className="overflow-y-auto flex-1 px-5 py-4 space-y-6">

                            {/* Sort by */}
                            <div>
                                <p className="text-sm font-semibold text-gray-700 dark:text-gray-300 mb-3">Sort by</p>
                                <div className="flex flex-col gap-2">
                                    {SORT_OPTIONS.map(opt => {
                                        const Icon = opt.icon;
                                        return (
                                            <button
                                                key={opt.value}
                                                onClick={() => setDraftSort(opt.value)}
                                                className={`flex items-center gap-3 px-4 py-3 rounded-xl border text-sm font-medium text-left transition-all ${
                                                    draftSort === opt.value
                                                        ? 'bg-blue-50 dark:bg-blue-900/30 border-blue-400 text-blue-700 dark:text-blue-300'
                                                        : 'bg-gray-50 dark:bg-zinc-800 border-gray-200 dark:border-zinc-700 text-gray-700 dark:text-gray-300'
                                                }`}
                                            >
                                                <Icon size={18} />
                                                {opt.label}
                                                {draftSort === opt.value && (
                                                    <span className="ml-auto w-5 h-5 rounded-full bg-blue-600 flex items-center justify-center">
                                                        <span className="w-2 h-2 bg-white rounded-full" />
                                                    </span>
                                                )}
                                            </button>
                                        );
                                    })}
                                </div>
                            </div>

                            {/* Price Range */}
                            <div>
                                <p className="text-sm font-semibold text-gray-700 dark:text-gray-300 mb-3">Price Range (ETB)</p>
                                <div className="flex gap-3 items-center">
                                    <input
                                        type="number"
                                        placeholder="Min"
                                        value={draftPrice.min}
                                        onChange={e => setDraftPrice({ ...draftPrice, min: e.target.value })}
                                        className="flex-1 p-3 bg-gray-50 dark:bg-zinc-800 border border-gray-200 dark:border-zinc-700 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                                    />
                                    <span className="text-gray-400 text-sm font-bold">–</span>
                                    <input
                                        type="number"
                                        placeholder="Max"
                                        value={draftPrice.max}
                                        onChange={e => setDraftPrice({ ...draftPrice, max: e.target.value })}
                                        className="flex-1 p-3 bg-gray-50 dark:bg-zinc-800 border border-gray-200 dark:border-zinc-700 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                                    />
                                </div>
                            </div>

                            {/* Listed Date */}
                            <div>
                                <p className="text-sm font-semibold text-gray-700 dark:text-gray-300 mb-3">Listed Date</p>
                                <div className="grid grid-cols-2 gap-2">
                                    {DATE_OPTIONS.map(opt => (
                                        <button
                                            key={opt.value}
                                            onClick={() => setDraftDate(opt.value)}
                                            className={`py-3 rounded-xl text-sm font-medium border transition-all ${
                                                draftDate === opt.value
                                                    ? 'bg-blue-50 dark:bg-blue-900/30 border-blue-400 text-blue-700 dark:text-blue-300'
                                                    : 'bg-gray-50 dark:bg-zinc-800 border-gray-200 dark:border-zinc-700 text-gray-600 dark:text-gray-300'
                                            }`}
                                        >
                                            {opt.label}
                                        </button>
                                    ))}
                                </div>
                            </div>

                            {/* Minimum Rating */}
                            <div>
                                <p className="text-sm font-semibold text-gray-700 dark:text-gray-300 mb-3">Minimum Rating</p>
                                <div className="flex gap-2">
                                    {[0, 1, 2, 3, 4, 5].map(r => (
                                        <button
                                            key={r}
                                            onClick={() => setDraftRating(r)}
                                            className={`flex-1 flex flex-col items-center py-2.5 rounded-xl border text-xs font-semibold transition-all ${
                                                draftRating === r
                                                    ? 'bg-yellow-50 dark:bg-yellow-900/30 border-yellow-400 text-yellow-700 dark:text-yellow-300'
                                                    : 'bg-gray-50 dark:bg-zinc-800 border-gray-200 dark:border-zinc-700 text-gray-500 dark:text-gray-400'
                                            }`}
                                        >
                                            {r === 0 ? (
                                                <span className="text-xs">All</span>
                                            ) : (
                                                <>
                                                    <Star size={14} className={`mb-0.5 ${draftRating === r ? 'fill-yellow-500 text-yellow-500' : 'text-gray-400'}`} />
                                                    <span>{r}+</span>
                                                </>
                                            )}
                                        </button>
                                    ))}
                                </div>
                            </div>
                        </div>

                        {/* Apply button */}
                        <div className="px-5 pt-3 pb-6 border-t border-gray-100 dark:border-zinc-800">
                            <button
                                onClick={applyFilters}
                                className="w-full bg-blue-600 text-white py-4 rounded-2xl font-bold text-base hover:bg-blue-700 transition-colors"
                            >
                                Show Results
                            </button>
                        </div>
                    </div>
                </>
            )}
        </div>
    );
};

export default Home;
