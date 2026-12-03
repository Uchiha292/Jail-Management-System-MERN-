import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import './apiConfig' // sets the backend address for every API request
import './auth' // attaches the login token to every API request
import App from './App.jsx'

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
