import { installLegacyPolyfills } from './utils/compat';
installLegacyPolyfills();

import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import './index.css';
import 'katex/dist/katex.min.css';

createRoot(document.getElementById('root')!).render(<App />);
