import { createRoot } from 'react-dom/client';
import { Overlay } from './overlay/Overlay';
import { connect, useApp } from './store/app';
import './styles/fonts.css';
import './styles/app.css';

document.documentElement.classList.add('is-overlay');
void connect();

function Root() {
  // Nothing to say while loading: a flash over the desktop would be worse.
  const ready = useApp((s) => !!s.settings);
  return ready ? <Overlay /> : null;
}

createRoot(document.getElementById('root')!).render(<Root />);
