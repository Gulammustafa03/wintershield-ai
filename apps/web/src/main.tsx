import { createRoot } from 'react-dom/client'
import { App } from './app/App'
import './styles/tokens.css'
import './styles/shell.css'
import './styles/operations.css'
import './styles/responsive.css'
import './styles/health.css'
import './styles/workflow.css'
import './styles/briefing.css'

createRoot(document.getElementById('root')!).render(<App />)
