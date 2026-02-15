import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import api from '../lib/api';
import ProductCard from '../components/ProductCard';
import { ArrowLeft, Plus, Loader2 } from 'lucide-react';

const MyListings = () => {
    const navigate = useNavigate();
    const [posts, setPosts] = useState([]);
    const [loading, setLoading] = useState(true);

    useEffect(() => {
        const fetchMyPosts = async () => {
            // Get User from InitData
            const tgUser = window.Telegram?.WebApp?.initDataUnsafe?.user;
            if (!tgUser) {
                setLoading(false);
                return;
            }

            try {
                const res = await api.get(`/posts/user/${tgUser.id}`);
                setPosts(res.data);
            } catch (e) {
                console.error("Failed to fetch user posts", e);
            } finally {
                setLoading(false);
            }
        };
        fetchMyPosts();
    }, []);

    if (loading) return <div className="flex justify-center p-10"><Loader2 className="animate-spin" /></div>;

    return (
        <div className="p-4 pb-24 max-w-lg mx-auto">
            <header className="flex items-center gap-3 mb-6">
                <button onClick={() => navigate('/')} className="p-2 rounded-full hover:bg-gray-100 dark:hover:bg-zinc-800">
                    <ArrowLeft size={24} />
                </button>
                <h1 className="text-xl font-bold">My Listings</h1>
            </header>

            {!window.Telegram?.WebApp?.initDataUnsafe?.user && (
                <div className="text-center p-4 bg-yellow-50 text-yellow-800 rounded-xl mb-4">
                    Please open this page from Telegram to see your listings.
                </div>
            )}

            {posts.length > 0 ? (
                <div className="grid grid-cols-2 gap-4">
                    {posts.map(post => (
                        <div key={post.id} className="relative">
                            <ProductCard post={post} />
                            {/* Overlay Status Badge if needed */}
                            <div className="absolute top-2 left-2 bg-black/70 text-white text-[10px] px-2 py-1 rounded-full uppercase font-bold">
                                {post.status}
                            </div>
                        </div>
                    ))}
                </div>
            ) : (
                <div className="text-center py-20">
                    <p className="text-gray-500 mb-4">You haven't listed anything yet.</p>
                    <button onClick={() => navigate('/create')} className="btn btn-primary bg-blue-600 text-white px-6 py-2 rounded-full">
                        Create First Listing
                    </button>
                </div>
            )}

            {/* Create FAB */}
            <button
                onClick={() => navigate('/create')}
                className="fixed bottom-20 right-6 bg-blue-600 text-white p-4 rounded-full shadow-lg hover:bg-blue-700 transition-all z-50"
            >
                <Plus size={24} />
            </button>
        </div>
    );
};

export default MyListings;
