import { hydrateRoot } from 'react-dom/client';
import { App } from './App.jsx';

const root = document.getElementById('root');
hydrateRoot(root, <App info={JSON.parse(document.getElementById('info').textContent)} />);
