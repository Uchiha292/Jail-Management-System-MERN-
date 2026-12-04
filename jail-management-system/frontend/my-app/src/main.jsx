import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import './styles/ui.css' // shared page, form and table styles
import './lib/apiConfig' // sets the backend address for every API request
import './lib/auth' // attaches the login token to every API request
import App from './App.jsx'

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
