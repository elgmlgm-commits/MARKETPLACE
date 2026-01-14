import axios from 'axios';

export const API_URL = import.meta.env.VITE_API_URL || "http://localhost:8001";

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
