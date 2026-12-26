import { createRoot } from 'react-dom/client';
import { App } from './App';
import { connect } from './store/app';
import './styles/fonts.css';
import './styles/app.css';

void connect();
createRoot(document.getElementById('root')!).render(<App />);
