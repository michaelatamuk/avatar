import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import App from './App';
import '@fontsource-variable/source-serif-4';
import '@fontsource-variable/inter';
import './styles/tokens.css';
import './styles/base.css';
import './styles.css';
import './styles/creative.css';
import './styles/studio-views.css';
import './styles/studios.css';
import './styles/quick-clip.css';
import './styles/creator-studios.css';
import './styles/apps.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter>
      <App />
    </BrowserRouter>
  </StrictMode>,
);

const isProduction = Boolean(
  (import.meta as unknown as { env?: { PROD?: boolean } }).env?.PROD,
);
if (isProduction && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => undefined);
  });
}
