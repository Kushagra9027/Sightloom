import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.jsx'
import { triggerChunkRecoveryReload } from './utils/lazyWithRetry.js'

if (typeof window !== 'undefined') {
  window.addEventListener('vite:preloadError', (event) => {
    if (triggerChunkRecoveryReload()) {
      event.preventDefault();
    }
  });
}

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
