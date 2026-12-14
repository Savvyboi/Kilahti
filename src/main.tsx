import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App'
import { initI18n } from './i18n'
import { useAppStore } from './store/useAppStore'

void initI18n(useAppStore.getState().locale).then(() => {
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <App />
    </StrictMode>,
  )
}).catch((err: unknown) => {
  console.error('Kilahti failed to start', err)
  const root = document.getElementById('root')
  if (root) root.textContent = 'Kilahti could not start. Please reload the page. / Kilahti ei käynnistynyt. Lataa sivu uudelleen.'
})

// Offline use: a small service worker caches the app shell (production builds only).
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`).catch((err: unknown) => {
      console.warn('[kilahti] service worker registration failed', err)
    })
  })
}
