import React, {StrictMode} from 'react';
import {createRoot} from 'react-dom/client';
import { installAuthNavigationDiagnostics } from './lib/authDiagnostics';
import App from './App.tsx';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import { ThemeProvider } from './context/ThemeContext.tsx';
import './index.css';

const Marketplace = React.lazy(() => import("./components/storeworks/FreeMarketplace"));
const marketplacePath = /^\/marketplace(?:\/|$)/.test(window.location.pathname);

installAuthNavigationDiagnostics();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary>
      {marketplacePath ? (
        <ThemeProvider>
          <React.Suspense
            fallback={
              <div className="min-h-screen bg-bg-app text-text-primary flex items-center justify-center p-6">
                <p className="text-sm font-medium text-text-muted">Loading StoreWorks Marketplace…</p>
              </div>
            }
          >
            <Marketplace />
          </React.Suspense>
        </ThemeProvider>
      ) : (
        <App />
      )}
    </ErrorBoundary>
  </StrictMode>,
);
