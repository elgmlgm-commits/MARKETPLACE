import React, { useEffect, useState } from 'react';
import api from '../lib/api';
import { BarChart3, Users, ShieldCheck, Settings, Eye, Package, UserX, Clock } from 'lucide-react';

const TABS = [
    { id: 'dashboard', label: 'Dashboard', icon: BarChart3 },
    { id: 'approvals', label: 'Approvals', icon: ShieldCheck },
    { id: 'users', label: 'Users', icon: Users },
    { id: 'settings', label: 'Settings', icon: Settings },
];

// ─── Dashboard Tab ───
function DashboardTab() {
    const [analytics, setAnalytics] = useState(null);
    const [loading, setLoading] = useState(true);

    useEffect(() => {
        api.get('/admin/analytics')
            .then(res => setAnalytics(res.data))
            .catch(() => setAnalytics(null))
            .finally(() => setLoading(false));
    }, []);

    if (loading) return <div className="p-4 text-center text-gray-500">Loading analytics...</div>;
    if (!analytics) return <div className="p-4 text-center text-red-500">Failed to load analytics</div>;

    const cards = [
        { label: 'Total Users', value: analytics.total_users, icon: Users, color: 'bg-blue-500' },
        { label: 'Total Posts', value: analytics.total_posts, icon: Package, color: 'bg-green-500' },
        { label: 'Total Views', value: analytics.total_views, icon: Eye, color: 'bg-purple-500' },
        { label: 'Pending', value: analytics.pending_posts, icon: Clock, color: 'bg-yellow-500' },
        { label: 'Approved', value: analytics.approved_posts, icon: ShieldCheck, color: 'bg-emerald-500' },
        { label: 'Blocked Users', value: analytics.blocked_users, icon: UserX, color: 'bg-red-500' },
        { label: 'Active Sellers', value: analytics.active_sellers, icon: Users, color: 'bg-indigo-500' },
    ];

    return (
        <div className="space-y-6">
            <div className="grid grid-cols-2 gap-3">
                {cards.map(card => (
                    <div key={card.label} className="bg-white dark:bg-zinc-800 rounded-xl p-4 shadow-sm border dark:border-zinc-700">
                        <div className="flex items-center gap-2 mb-2">
                            <div className={`${card.color} p-1.5 rounded-lg`}>
                                <card.icon size={14} className="text-white" />
                            </div>
                            <span className="text-xs text-gray-500 dark:text-gray-400">{card.label}</span>
                        </div>
                        <p className="text-2xl font-bold">{card.value}</p>
                    </div>
                ))}
            </div>

            {analytics.top_viewed_posts?.length > 0 && (
                <div className="bg-white dark:bg-zinc-800 rounded-xl p-4 shadow-sm border dark:border-zinc-700">
                    <h3 className="font-semibold mb-3 text-sm">Top Viewed Posts</h3>
                    <div className="space-y-2">
                        {analytics.top_viewed_posts.map((post, i) => (
                            <div key={post.id} className="flex justify-between items-center text-sm py-1 border-b dark:border-zinc-700 last:border-0">
                                <span className="truncate flex-1">{i + 1}. {post.title}</span>
                                <span className="text-gray-500 ml-2 whitespace-nowrap">{post.views} views</span>
                            </div>
                        ))}
                    </div>
                </div>
            )}

            {analytics.recent_users?.length > 0 && (
                <div className="bg-white dark:bg-zinc-800 rounded-xl p-4 shadow-sm border dark:border-zinc-700">
                    <h3 className="font-semibold mb-3 text-sm">Recent Users</h3>
                    <div className="space-y-2">
                        {analytics.recent_users.map(user => (
                            <div key={user.id} className="flex justify-between items-center text-sm py-1 border-b dark:border-zinc-700 last:border-0">
                                <span>@{user.username || 'unknown'}</span>
                                <span className="text-xs text-gray-400">{user.role}</span>
                            </div>
                        ))}
                    </div>
                </div>
            )}
        </div>
    );
}

// ─── Approvals Tab ───
function ApprovalsTab() {
    const [pendingPosts, setPendingPosts] = useState([]);
    const [loading, setLoading] = useState(true);

    useEffect(() => { fetchPending(); }, []);

    const fetchPending = async () => {
        try {
            const res = await api.get('/admin/posts/pending');
            setPendingPosts(res.data);
        } catch (error) {
            console.error("Not authorized or error", error);
        } finally {
            setLoading(false);
        }
    };

    const handleAction = async (id, action) => {
        try {
            if (action === 'approve') {
                await api.post(`/admin/posts/${id}/approve`);
            } else {
                await api.post(`/admin/posts/${id}/reject`, null, { params: { reason: "Admin rejected" } });
            }
            setPendingPosts(prev => prev.filter(p => p.id !== id));
        } catch (e) {
            alert("Action failed");
        }
    };

    if (loading) return <div className="p-4 text-center text-gray-500">Loading...</div>;

    return (
        <div className="space-y-4">
            {pendingPosts.length === 0 ? (
                <div className="text-center py-10 text-gray-500">No pending posts.</div>
            ) : pendingPosts.map(post => (
                <div key={post.id} className="bg-white dark:bg-zinc-800 rounded-xl p-4 shadow-sm border dark:border-zinc-700">
                    <div className="flex gap-4">
                        {post.images?.[0] && (
                            <img
                                src={post.images[0].startsWith('http') ? post.images[0] : `${api.defaults.baseURL}${post.images[0]}`}
                                className="w-20 h-20 object-cover rounded-md"
                                alt=""
                            />
                        )}
                        <div className="flex-1 min-w-0">
                            <h3 className="font-bold truncate">{post.title}</h3>
                            <p className="text-sm text-gray-500 mb-1">{post.price} ETB</p>
                            <p className="text-xs truncate text-gray-400">{post.description}</p>
                        </div>
                    </div>
                    <div className="mt-3 flex gap-2">
                        <button onClick={() => handleAction(post.id, 'approve')} className="flex-1 py-2 bg-green-600 text-white text-sm rounded-lg font-medium">Approve</button>
                        <button onClick={() => handleAction(post.id, 'reject')} className="flex-1 py-2 bg-red-600 text-white text-sm rounded-lg font-medium">Reject</button>
                    </div>
                    {(post.payment_screenshot || post.payment?.screenshot_file_id) && (
                        <div className="mt-4 border-t dark:border-zinc-700 pt-3">
                            <p className="text-xs font-semibold mb-2 text-gray-600">Payment Verification</p>
                            <img
                                src={(() => {
                                    const src = post.payment_screenshot || post.payment?.screenshot_file_id;
                                    if (src?.startsWith('http')) return src;
                                    if (src?.startsWith('/')) return `${api.defaults.baseURL}${src}`;
                                    return `${api.defaults.baseURL}/proxy/image/${src}`;
                                })()}
                                className="w-full h-auto max-h-60 object-contain rounded-lg border border-gray-200 dark:border-zinc-700 bg-gray-50 dark:bg-zinc-900"
                                alt="Payment Screenshot"
                            />
                        </div>
                    )}
                </div>
            ))}
        </div>
    );
}

// ─── Users Tab ───
function UsersTab() {
    const [users, setUsers] = useState([]);
    const [search, setSearch] = useState('');
    const [loading, setLoading] = useState(true);

    useEffect(() => { fetchUsers(); }, []);

    const fetchUsers = async (q = '') => {
        setLoading(true);
        try {
            const params = q ? { search: q } : {};
            const res = await api.get('/admin/users', { params });
            setUsers(res.data);
        } catch (e) {
            console.error(e);
        } finally {
            setLoading(false);
        }
    };

    const handleSearch = (e) => {
        e.preventDefault();
        fetchUsers(search);
    };

    const toggleBlock = async (userId) => {
        try {
            const res = await api.post(`/admin/users/${userId}/block`);
            setUsers(prev => prev.map(u => u.id === userId ? { ...u, is_blocked: res.data.is_blocked } : u));
        } catch (e) {
            alert("Failed to update user");
        }
    };

    const changeRole = async (userId, role) => {
        try {
            const res = await api.post(`/admin/users/${userId}/role`, null, { params: { role } });
            setUsers(prev => prev.map(u => u.id === userId ? { ...u, role: res.data.role } : u));
        } catch (e) {
            alert("Failed to update role");
        }
    };

    return (
        <div className="space-y-4">
            <form onSubmit={handleSearch} className="flex gap-2">
                <input
                    type="text"
                    placeholder="Search by username..."
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    className="flex-1 px-3 py-2 bg-gray-100 dark:bg-zinc-800 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
                <button type="submit" className="px-4 py-2 bg-blue-600 text-white rounded-lg text-sm font-medium">Search</button>
            </form>

            {loading ? (
                <div className="text-center py-10 text-gray-500">Loading users...</div>
            ) : users.length === 0 ? (
                <div className="text-center py-10 text-gray-500">No users found.</div>
            ) : (
                <div className="space-y-2">
                    {users.map(user => (
                        <div key={user.id} className="bg-white dark:bg-zinc-800 rounded-xl p-4 shadow-sm border dark:border-zinc-700">
                            <div className="flex justify-between items-start">
                                <div>
                                    <p className="font-medium">@{user.username || 'unknown'}</p>
                                    <p className="text-xs text-gray-400">ID: {user.telegram_id}</p>
                                    <div className="flex gap-2 mt-1">
                                        <span className={`text-xs px-2 py-0.5 rounded-full ${
                                            user.role === 'admin' ? 'bg-purple-100 text-purple-700 dark:bg-purple-900 dark:text-purple-300' :
                                            user.role === 'seller' ? 'bg-blue-100 text-blue-700 dark:bg-blue-900 dark:text-blue-300' :
                                            'bg-gray-100 text-gray-600 dark:bg-zinc-700 dark:text-gray-300'
                                        }`}>
                                            {user.role}
                                        </span>
                                        <span className="text-xs text-gray-400">{user.post_count} posts</span>
                                    </div>
                                </div>
                                <div className="flex flex-col gap-1.5 items-end">
                                    <button
                                        onClick={() => toggleBlock(user.id)}
                                        className={`text-xs px-3 py-1 rounded-lg font-medium ${
                                            user.is_blocked
                                                ? 'bg-green-100 text-green-700 dark:bg-green-900 dark:text-green-300'
                                                : 'bg-red-100 text-red-700 dark:bg-red-900 dark:text-red-300'
                                        }`}
                                    >
                                        {user.is_blocked ? 'Unblock' : 'Block'}
                                    </button>
                                    <select
                                        value={user.role}
                                        onChange={(e) => changeRole(user.id, e.target.value)}
                                        className="text-xs px-2 py-1 bg-gray-100 dark:bg-zinc-700 rounded-lg border-none focus:ring-1 focus:ring-blue-500"
                                    >
                                        <option value="user">User</option>
                                        <option value="seller">Seller</option>
                                        <option value="admin">Admin</option>
                                    </select>
                                </div>
                            </div>
                        </div>
                    ))}
                </div>
            )}
        </div>
    );
}

// ─── Settings Tab ───
function SettingsTab() {
    const [settings, setSettings] = useState({});
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);

    useEffect(() => {
        api.get('/admin/settings')
            .then(res => setSettings(res.data))
            .catch(() => {})
            .finally(() => setLoading(false));
    }, []);

    const toggleSetting = async (key) => {
        const currentValue = settings[key] || 'false';
        const newValue = currentValue === 'true' ? 'false' : 'true';
        setSaving(true);
        try {
            await api.put('/admin/settings', { key, value: newValue });
            setSettings(prev => ({ ...prev, [key]: newValue }));
        } catch (e) {
            alert("Failed to update setting");
        } finally {
            setSaving(false);
        }
    };

    if (loading) return <div className="p-4 text-center text-gray-500">Loading settings...</div>;

    const toggleItems = [
        { key: 'analytics_enabled', label: 'Analytics Tracking', description: 'Track post views and user activity' },
        { key: 'notifications_enabled', label: 'Notifications', description: 'Send notifications to users on new listings' },
    ];

    return (
        <div className="space-y-4">
            <div className="bg-white dark:bg-zinc-800 rounded-xl shadow-sm border dark:border-zinc-700 divide-y dark:divide-zinc-700">
                {toggleItems.map(item => (
                    <div key={item.key} className="flex items-center justify-between p-4">
                        <div>
                            <p className="font-medium text-sm">{item.label}</p>
                            <p className="text-xs text-gray-400">{item.description}</p>
                        </div>
                        <button
                            onClick={() => toggleSetting(item.key)}
                            disabled={saving}
                            className={`relative w-12 h-6 rounded-full transition-colors ${
                                settings[item.key] === 'true' ? 'bg-blue-600' : 'bg-gray-300 dark:bg-zinc-600'
                            }`}
                        >
                            <span className={`absolute top-0.5 left-0.5 w-5 h-5 bg-white rounded-full shadow transition-transform ${
                                settings[item.key] === 'true' ? 'translate-x-6' : 'translate-x-0'
                            }`} />
                        </button>
                    </div>
                ))}
            </div>
        </div>
    );
}

// ─── Main Admin Component ───
const Admin = () => {
    const [activeTab, setActiveTab] = useState('dashboard');
    const [authorized, setAuthorized] = useState(null);

    useEffect(() => {
        api.get('/admin/posts/pending')
            .then(() => setAuthorized(true))
            .catch(() => setAuthorized(false));
    }, []);

    if (authorized === null) return <div className="p-4 text-center text-gray-500">Checking authorization...</div>;
    if (authorized === false) return <div className="p-4 text-center text-red-500 font-medium">Access Denied. Admin only.</div>;

    return (
        <div className="p-4 max-w-lg mx-auto">
            <h1 className="text-xl font-bold mb-4">Admin Dashboard</h1>

            {/* Tab Navigation */}
            <div className="flex gap-1 mb-6 bg-gray-100 dark:bg-zinc-800 rounded-xl p-1">
                {TABS.map(tab => (
                    <button
                        key={tab.id}
                        onClick={() => setActiveTab(tab.id)}
                        className={`flex-1 flex items-center justify-center gap-1.5 py-2 px-2 rounded-lg text-xs font-medium transition-colors ${
                            activeTab === tab.id
                                ? 'bg-white dark:bg-zinc-700 shadow-sm text-blue-600 dark:text-blue-400'
                                : 'text-gray-500 hover:text-gray-700 dark:hover:text-gray-300'
                        }`}
                    >
                        <tab.icon size={14} />
                        <span className="hidden sm:inline">{tab.label}</span>
                    </button>
                ))}
            </div>

            {/* Tab Content */}
            {activeTab === 'dashboard' && <DashboardTab />}
            {activeTab === 'approvals' && <ApprovalsTab />}
            {activeTab === 'users' && <UsersTab />}
            {activeTab === 'settings' && <SettingsTab />}
        </div>
    );
};

export default Admin;
