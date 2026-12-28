import { createRoot } from 'react-dom/client';
import App from './App';
import { trackWindow } from './window-lifetime';
import './styles.css';

createRoot(document.getElementById('root')!).render(<App />);
trackWindow();
window.addEventListener('pageshow', event => {
  if (event.persisted) trackWindow();
});
