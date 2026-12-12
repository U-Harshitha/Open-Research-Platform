import React from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import App from './App.jsx';
import ErrorBoundary from './components/ErrorBoundary.jsx';
import './index.css';

// xray:base
// Vite's BASE_URL is the sub-path the app is mounted on (e.g. /research/).
const basename = import.meta.env.BASE_URL.replace(/\/$/, '') || '/';
// xray:end

// A clean load means any earlier stale-build reload worked; allow another next time.
window.addEventListener('load', () => setTimeout(() => { try { sessionStorage.removeItem('orn:reloaded-for-update'); } catch { /* ignore */ } }, 10000));

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <ErrorBoundary>
      <BrowserRouter basename={basename}>
        <App />
      </BrowserRouter>
    </ErrorBoundary>
  </React.StrictMode>
);
