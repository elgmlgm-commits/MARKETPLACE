import { useEffect } from 'react';
import { BrowserRouter, Routes, Route, useNavigate, useLocation } from 'react-router-dom';
import Home from './pages/Home';
import ProductDetail from './pages/ProductDetail';
import Admin from './pages/Admin';
import CreateEditPost from './pages/CreateEditPost';
import MyListings from './pages/MyListings';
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

      // Get the start parameter from Telegram (if any)
      const startParam = window.Telegram.WebApp.initDataUnsafe?.start_param;
      if (startParam) {
        // Handle startapp parameter (e.g., "product_47" -> "/product/47")
        if (startParam.startsWith('product_')) {
          const productId = startParam.replace('product_', '');
          navigate(`/product/${productId}`, { replace: true });
        }
      }
    }

    // Also check the actual URL path - if we're opened with a direct URL
    // and the current location doesn't match, force navigation
    const currentPath = window.location.pathname;
    if (currentPath !== '/' && currentPath !== location.pathname) {
      navigate(currentPath, { replace: true });
    }
  }, []);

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
