import React, {StrictMode} from 'react';
import {createRoot} from 'react-dom/client';
import { installAuthNavigationDiagnostics } from './lib/authDiagnostics';
import App from './App.tsx';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import './index.css';

const Marketplace = React.lazy(() => import("./components/storeworks/FreeMarketplace"));
const marketplacePath = /^\/marketplace(?:\/|$)/.test(window.location.pathname);

installAuthNavigationDiagnostics();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary>
      {marketplacePath ? <React.Suspense fallback={<p>Loading marketplace…</p>}><Marketplace /></React.Suspense> : <App />}
    </ErrorBoundary>
  </StrictMode>,
);
