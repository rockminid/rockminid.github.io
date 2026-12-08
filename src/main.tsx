import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import './index.css';
import './apple.css'; // experiment: Apple-inspired skin

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary area="application root">
      <App />
    </ErrorBoundary>
  </StrictMode>,
);
