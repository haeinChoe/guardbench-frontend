import { createRoot } from 'react-dom/client'
import './index.css'
import { startApp } from './startApp.tsx'

void startApp(createRoot(document.getElementById('root')!))
