import { createRoot } from 'react-dom/client';
import { App } from './App';
import './styles.css';

// The list restores its own position: the browser would do it before it is shown.
window.history.scrollRestoration = 'manual';

createRoot(document.getElementById('root') as HTMLElement).render(<App />);
