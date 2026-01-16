import React, { useEffect, useState } from 'react';
import api from '../lib/api';

const Admin = () => {
    const [pendingPosts, setPendingPosts] = useState([]);
    const [loading, setLoading] = useState(true);

    useEffect(() => {
        fetchPending();
    }, []);

    const fetchPending = async () => {
        try {
            const res = await api.get('/admin/posts/pending');
            setPendingPosts(res.data);
        } catch (error) {
            console.error("Not authorized or error", error);
            // alert("Access Denied");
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
            // Remove from list
            setPendingPosts(prev => prev.filter(p => p.id !== id));
        } catch (e) {
            alert("Action failed");
        }
    };

    if (loading) return <div className="p-4">Loading authorization...</div>;

    return (
        <div className="p-4 max-w-lg mx-auto">
            <h1 className="text-xl font-bold mb-4">Pending Approvals</h1>
            <div className="space-y-4">
                {pendingPosts.length === 0 ? "No pending posts." : pendingPosts.map(post => (
                    <div key={post.id} className="card">
                        <div className="flex gap-4">
                            {post.images?.[0] && (
                                <img src={post.images[0]} className="w-20 h-20 object-cover rounded-md" />
                            )}
                            <div className="flex-1">
                                <h3 className="font-bold">{post.title}</h3>
                                <p className="text-sm text-gray-500 mb-1">{post.price} ETB</p>
                                <p className="text-xs truncate">{post.description}</p>
                            </div>
                        </div>
                        <div className="mt-3 flex gap-2">
                            <button onClick={() => handleAction(post.id, 'approve')} className="flex-1 btn bg-green-600 text-white text-sm">Approve</button>
                            <button onClick={() => handleAction(post.id, 'reject')} className="flex-1 btn bg-red-600 text-white text-sm">Reject</button>
                        </div>
                        {(post.payment_screenshot || post.payment?.screenshot_file_id) && (
                            <div className="mt-4 border-t pt-3">
                                <p className="text-xs font-semibold mb-2 text-gray-600">Payment Verification</p>
                                <img
                                    src={(post.payment_screenshot || post.payment.screenshot_file_id).startsWith('/') ?
                                        `${api.defaults.baseURL}${post.payment_screenshot || post.payment.screenshot_file_id}` :
                                        `${api.defaults.baseURL}/proxy/image/${post.payment_screenshot || post.payment.screenshot_file_id}`
                                    }
                                    className="w-full h-auto max-h-60 object-contain rounded-lg border border-gray-200 bg-gray-50"
                                    alt="Payment Screenshot"
                                />
                            </div>
                        )}
                    </div>
                ))}
            </div>
        </div>
    );
};

export default Admin;
