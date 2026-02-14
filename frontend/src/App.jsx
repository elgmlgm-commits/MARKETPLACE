import { useEffect } from 'react';
import { BrowserRouter, Routes, Route, useNavigate, useLocation } from 'react-router-dom';
import Home from './pages/Home';
import ProductDetail from './pages/ProductDetail';
import Admin from './pages/Admin';
import CreateEditPost from './pages/CreateEditPost';
import MyListings from './pages/MyListings';
import Favorites from './pages/Favorites';
import About from './pages/About';
import BottomNav from './components/BottomNav';

// Component to handle deep linking from Telegram Mini App
function DeepLinkHandler() {
  const navigate = useNavigate();
  const location = useLocation();

  useEffect(() => {
    // Initialize Telegram WebApp
    if (window.Telegram?.WebApp) {
      window.Telegram.WebApp.ready();
      window.Telegram.WebApp.expand();
      // Request full screen on newer Telegram clients (v8.0+)
      try { window.Telegram.WebApp.requestFullscreen?.(); } catch {}
      // Disable vertical swipe to close so users can scroll freely
      try { window.Telegram.WebApp.disableVerticalSwipes?.(); } catch {}

      // Get the start parameter from Telegram
      const startParam = window.Telegram.WebApp.initDataUnsafe?.start_param;

      if (startParam && startParam.startsWith('product_')) {
        // Format: product_{id} or product_{id}_{timestamp}
        // Extract just the product ID (first number after product_)
        const parts = startParam.replace('product_', '').split('_');
        const productId = parts[0];
        const targetPath = `/product/${productId}`;

        // Check if we've already handled this exact start_param (includes timestamp)
        const lastHandled = sessionStorage.getItem('lastStartParam');

        if (lastHandled !== startParam) {
          // New start_param (different product or different timestamp), navigate
          sessionStorage.setItem('lastStartParam', startParam);
          navigate(targetPath, { replace: true });
        }
      }
    }

    // Check the actual URL path (handles direct web_app links with ?t=timestamp)
    const currentPath = window.location.pathname;
    const urlParams = new URLSearchParams(window.location.search);
    const timestamp = urlParams.get('t');

    // If we have a different path or a new timestamp parameter, navigate
    if (currentPath !== '/' && currentPath !== location.pathname) {
      navigate(currentPath, { replace: true });
    } else if (timestamp && currentPath === location.pathname) {
      // Same path but new timestamp - force re-render by navigating
      const lastTimestamp = sessionStorage.getItem('lastTimestamp');
      if (lastTimestamp !== timestamp) {
        sessionStorage.setItem('lastTimestamp', timestamp);
        navigate(currentPath, { replace: true });
      }
    }
  }, [location.pathname, navigate]);

  return null;
}

function AppContent() {
  return (
    <div className="min-h-screen bg-gray-50 dark:bg-zinc-900 text-gray-900 dark:text-gray-100 pb-20">
      <DeepLinkHandler />
      <Routes>
        <Route path="/" element={<Home />} />
        <Route path="/product/:id" element={<ProductDetail />} />
        <Route path="/create" element={<CreateEditPost />} />
        <Route path="/edit/:id" element={<CreateEditPost />} />
        <Route path="/mine" element={<MyListings />} />
        <Route path="/favorites" element={<Favorites />} />
        <Route path="/about" element={<About />} />
        <Route path="/admin" element={<Admin />} />
      </Routes>
      <BottomNav />
    </div>
  );
}

function App() {
  return (
    <BrowserRouter>
      <AppContent />
    </BrowserRouter>
  );
}

export default App;
