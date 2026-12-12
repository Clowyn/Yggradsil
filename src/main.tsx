import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { installDomTranslateGuard } from './lib/domTranslateGuard'
import { installChunkLoadRecovery } from './lib/chunkLoadRecovery'

installDomTranslateGuard()
installChunkLoadRecovery()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
