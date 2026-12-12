import ReactDOM from 'react-dom/client'
import { initTheme } from './lib/theme'

initTheme()

const root = ReactDOM.createRoot(document.getElementById('root')!)
if (window.location.pathname === '/share') {
  void import('./components/PublicAuditPortal').then(({ default: Portal }) => root.render(<Portal />))
} else {
  void Promise.all([import('./App'), import('./index.css')]).then(([{ default: App }]) => root.render(<App />))
}
