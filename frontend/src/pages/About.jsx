import React from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft, MessageCircle, Shield, ShoppingBag, Users } from 'lucide-react';

const About = () => {
    const navigate = useNavigate();
    // TODO: Replace with your actual Telegram username (e.g., 'yourusername' without @)
    // Note: Phone numbers/IDs like '8159567842' won't work - must be a username
    const TELEGRAM_CONTACT_ID = 'yourusername'; // Change this to your real username

    const handleContact = () => {
        window.open(`https://t.me/${TELEGRAM_CONTACT_ID}`, '_blank');
    };

    return (
        <div className="pb-20 pt-4 px-4 min-h-screen bg-gray-50 dark:bg-zinc-900 text-gray-900 dark:text-white">
            <div className="flex items-center gap-3 mb-6">
                <button onClick={() => navigate(-1)} className="p-2 -ml-2 rounded-full hover:bg-gray-200 dark:hover:bg-zinc-800">
                    <ArrowLeft size={24} />
                </button>
                <h1 className="text-2xl font-bold">About Us</h1>
            </div>

            {/* Hero Section */}
            <div className="bg-gradient-to-br from-blue-600 to-blue-800 rounded-2xl p-6 text-white mb-6">
                <div className="flex items-center gap-3 mb-3">
                    <img src="/logo.jpeg" alt="Shoptera Logo" className="h-14 w-14 rounded-xl object-cover" />
                    <div>
                        <h2 className="text-xl font-bold">Shoptera</h2>
                        <p className="text-blue-200 text-sm">Your Trusted Marketplace</p>
                    </div>
                </div>
                <p className="text-sm text-blue-100 leading-relaxed">
                    Shoptera is a Telegram-based marketplace connecting buyers and sellers in Ethiopia.
                    Buy and sell products easily, safely, and conveniently right from your Telegram app.
                </p>
            </div>

            {/* Features */}
            <div className="space-y-3 mb-6">
                <h3 className="font-semibold text-sm text-gray-500 dark:text-gray-400 uppercase tracking-wide">What We Offer</h3>
                {[
                    { icon: ShoppingBag, title: 'Easy Listings', desc: 'Post your items for sale in minutes with photos and details.' },
                    { icon: Shield, title: 'Verified Posts', desc: 'All listings are reviewed before going live to ensure quality.' },
                    { icon: Users, title: 'Growing Community', desc: 'Join a growing community of buyers and sellers across Ethiopia.' },
                ].map(item => (
                    <div key={item.title} className="bg-white dark:bg-zinc-800 rounded-xl p-4 shadow-sm border dark:border-zinc-700 flex gap-3">
                        <div className="bg-blue-100 dark:bg-blue-900 p-2 rounded-lg h-fit">
                            <item.icon size={20} className="text-blue-600 dark:text-blue-400" />
                        </div>
                        <div>
                            <h4 className="font-semibold text-sm">{item.title}</h4>
                            <p className="text-xs text-gray-500 dark:text-gray-400 mt-0.5">{item.desc}</p>
                        </div>
                    </div>
                ))}
            </div>

            {/* Contact Us */}
            <div className="bg-white dark:bg-zinc-800 rounded-2xl p-6 shadow-sm border dark:border-zinc-700">
                <h3 className="font-bold text-lg mb-2">Contact Us</h3>
                <p className="text-sm text-gray-500 dark:text-gray-400 mb-4">
                    Have questions, feedback, or need help? Reach out to us directly on Telegram.
                </p>
                <button
                    onClick={handleContact}
                    className="w-full flex items-center justify-center gap-2 py-3 bg-blue-600 hover:bg-blue-700 text-white rounded-xl font-medium transition-colors"
                >
                    <MessageCircle size={20} />
                    Message Us on Telegram
                </button>
                <p className="text-xs text-center text-gray-400 mt-3">
                    Telegram ID: {TELEGRAM_CONTACT_ID}
                </p>
            </div>
        </div>
    );
};

export default About;
