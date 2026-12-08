import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import './index.css';
import './apple.css'; // modern look (default); applies under html.apple, see ThemeContext

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary area="application root">
      <App />
    </ErrorBoundary>
  </StrictMode>,
);
