import './index.css';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { atDoor } from './lib/mode';

const el = document.getElementById('root');
if (!el) throw new Error('#root missing');
// The door comes without the router, the editor and the database client: it is the first thing a stranger loads.
const App = atDoor ? (await import('./pages/Door')).Door : (await import('./App')).App;
createRoot(el).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
