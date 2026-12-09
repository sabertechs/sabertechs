import React from 'react'
import ReactDOM from 'react-dom/client'
import App from '@/App.jsx'
import '@/index.css'

// Browsers report "ResizeObserver loop completed with undelivered notifications"
// as a benign window error whenever a measured element (dropdowns, tabs, tables)
// resizes inside the same frame. Nothing is broken and nothing needs re-running,
// so stop the notification from surfacing as an app error.
window.addEventListener('error', (event) => {
  if (event?.message?.includes('ResizeObserver loop')) {
    event.stopImmediatePropagation();
  }
});

ReactDOM.createRoot(document.getElementById('root')).render(
  // <React.StrictMode>
  <App />
  // </React.StrictMode>,
)

if (import.meta.hot) {
  import.meta.hot.on('vite:beforeUpdate', () => {
    window.parent?.postMessage({ type: 'sandbox:beforeUpdate' }, '*');
  });
  import.meta.hot.on('vite:afterUpdate', () => {
    window.parent?.postMessage({ type: 'sandbox:afterUpdate' }, '*');
  });
}