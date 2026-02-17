import { useEffect, Component } from 'react';
import { BrowserRouter, Routes, Route, useNavigate, useLocation } from 'react-router-dom';
import Home from './pages/Home';
import ProductDetail from './pages/ProductDetail';
import Admin from './pages/Admin';
import CreateEditPost from './pages/CreateEditPost';
import MyListings from './pages/MyListings';
import Favorites from './pages/Favorites';
import About from './pages/About';
import BottomNav from './components/BottomNav';

// Error Boundary - catches JS crashes and shows error instead of white screen
class ErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error) {
    return { hasError: true, error };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div style={{ padding: '2rem', textAlign: 'center', fontFamily: 'sans-serif' }}>
          <h2 style={{ color: '#e53e3e', marginBottom: '1rem' }}>Something went wrong</h2>
          <p style={{ color: '#666', marginBottom: '1rem' }}>
            Please close and reopen the app. If the issue persists, clear the app cache.
          </p>
          <details style={{ textAlign: 'left', background: '#f5f5f5', padding: '1rem', borderRadius: '8px' }}>
            <summary style={{ cursor: 'pointer', fontWeight: 'bold' }}>Error Details</summary>
            <pre style={{ whiteSpace: 'pre-wrap', fontSize: '12px', marginTop: '0.5rem', color: '#c00' }}>
              {this.state.error?.toString()}
            </pre>
          </details>
          <button
            onClick={() => window.location.reload()}
            style={{ marginTop: '1rem', padding: '0.75rem 1.5rem', background: '#3b82f6', color: 'white', border: 'none', borderRadius: '8px', fontSize: '16px' }}
          >
            Reload App
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

// Component to handle deep linking from Telegram Mini App
function DeepLinkHandler() {
  const navigate = useNavigate();
  const location = useLocation();

  useEffect(() => {
    // Initialize Telegram WebApp
    if (window.Telegram?.WebApp) {
      window.Telegram.WebApp.ready();
      // Note: expand() and requestFullscreen() removed to keep compact mode
      // Disable vertical swipe to close so users can scroll freely
      try { window.Telegram.WebApp.disableVerticalSwipes?.(); } catch (e) { /* ignore */ }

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
    <ErrorBoundary>
      <BrowserRouter>
        <AppContent />
      </BrowserRouter>
    </ErrorBoundary>
  );
}

export default App;
