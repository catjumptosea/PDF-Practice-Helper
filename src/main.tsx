import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App'
import './styles/app.css'
import { useSessionStore } from './store/useSessionStore'

if (import.meta.env.DEV) {
  ;(window as unknown as { __store: typeof useSessionStore }).__store = useSessionStore
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
