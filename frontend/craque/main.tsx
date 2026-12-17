import { createRoot } from 'react-dom/client';
import '../src/index.css';
import '../src/official/theme.css';
import { Craque } from '../src/craque/Craque';
import '../src/craque/themes.css';
import '../src/craque/craque.css';

createRoot(document.getElementById('root')!).render(<Craque />);
