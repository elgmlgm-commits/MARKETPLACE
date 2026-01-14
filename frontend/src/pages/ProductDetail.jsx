import React, { useEffect, useState } from 'react';
import { useParams, Link } from 'react-router-dom';
import api, { API_URL } from '../lib/api';
import { ArrowLeft, User } from 'lucide-react';

const ProductDetail = () => {
    const { id } = useParams();
    const [post, setPost] = useState(null);
    const [loading, setLoading] = useState(true);

    useEffect(() => {
        // In a real app we would have a specific endpoint for detail: /posts/{id}
        // I need to implement that or filter from list?
        // I implemented crud.get_post but not an endpoint for single post by ID specifically for public?
        // Wait, `get_posts` returns list. I didn't add route for single post in `posts.py`!
        // I will add it now or just fetch list and find? 
        // Fetching list is inefficient. I will add the route in next step.
        // For now, I will assume the endpoint exists: GET /posts/{id}

        api.get(`/posts/${id}`).then(res => {
            // Oh wait, I didn't make the route yet! 
            // I'll stick to a placeholder or assume I'll fix it.
            // I will fix the backend in the next turn.
            setPost(res.data);
        }).catch(e => {
            console.error(e);
        }).finally(() => setLoading(false));
    }, [id]);

    if (loading) return <div className="p-4 text-center">Loading...</div>;
    if (!post) return <div className="p-4 text-center">Item not found.</div>;

    let imageUrl = post.images?.[0];
    if (imageUrl && !imageUrl.startsWith('http')) {
        imageUrl = `${API_URL}${imageUrl}`;
    }

    return (
        <div className="pb-20">
            <div className="relative">
                <Link to="/" className="absolute top-4 left-4 z-10 bg-white/50 p-2 rounded-full backdrop-blur-md">
                    <ArrowLeft size={20} />
                </Link>
                <div className="aspect-square bg-gray-200">
                    {imageUrl && <img src={imageUrl} className="w-full h-full object-cover" />}
                </div>
            </div>

            <div className="p-5">
                <div className="flex justify-between items-start">
                    <h1 className="text-2xl font-bold">{post.title}</h1>
                    <span className="text-xl font-bold text-blue-600">{post.price} ETB</span>
                </div>

                <div className="mt-4 flex items-center gap-3 p-3 bg-gray-100 dark:bg-zinc-800 rounded-lg">
                    <div className="w-10 h-10 bg-gray-300 rounded-full flex items-center justify-center">
                        <User size={20} />
                    </div>
                    <div>
                        <p className="text-sm font-semibold">Seller Info</p>
                        <p className="text-sm text-gray-500">{post.contact_info}</p>
                    </div>
                </div>

                <div className="mt-6">
                    <h3 className="font-semibold mb-2">Description</h3>
                    <p className="text-gray-600 dark:text-gray-300 leading-relaxed whitespace-pre-wrap">
                        {post.description}
                    </p>
                </div>
            </div>

            <div className="fixed bottom-0 left-0 right-0 p-4 bg-white dark:bg-zinc-900 border-t border-gray-200 dark:border-zinc-800 flex gap-3">
                {post.contact_info && (
                    <a href={`https://t.me/${post.contact_info.replace('@', '').replace('https://t.me/', '')}`}
                        target="_blank"
                        className="flex-1 block text-center btn btn-primary py-3 text-lg bg-blue-500 hover:bg-blue-600"
                    >
                        Chat
                    </a>
                )}
                {post.phone && (
                    <a href={`tel:${post.phone}`}
                        className="flex-1 block text-center btn btn-primary py-3 text-lg bg-green-500 hover:bg-green-600"
                    >
                        Call
                    </a>
                )}
            </div>
        </div>
    );
};

export default ProductDetail;
