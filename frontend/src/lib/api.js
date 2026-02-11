import axios from 'axios';

// Hardcoded Production URL to ensure connectivity (Render Free Tier)
export const API_URL = "https://marketplace-90bl.onrender.com";

const api = axios.create({
    baseURL: API_URL,
});

api.interceptors.request.use((config) => {
    // Add initData to headers if available
    if (window.Telegram?.WebApp?.initData) {
        config.headers['X-Telegram-Init-Data'] = window.Telegram.WebApp.initData;
    }
    return config;
});

// Auto-register user on app startup
let authPromise = null;
export function ensureAuth() {
    if (!authPromise && window.Telegram?.WebApp?.initData) {
        authPromise = api.post('/users/auth')
            .then(res => res.data)
            .catch(err => {
                console.error("Auto-auth failed:", err);
                authPromise = null;
                return null;
            });
    }
    return authPromise;
}

// Trigger auth immediately if in Telegram
if (window.Telegram?.WebApp?.initData) {
    ensureAuth();
}

export default api;
