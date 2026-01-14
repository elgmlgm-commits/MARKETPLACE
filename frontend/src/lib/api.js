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

export default api;
