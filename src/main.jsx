import React from 'react';
import {createRoot} from 'react-dom/client';
import '@fontsource-variable/dm-sans';
import '@fontsource/ibm-plex-mono/latin-500.css';
import '@fontsource/press-start-2p/latin-400.css';
import '@fontsource/vt323/latin-400.css';
import '@fontsource/silkscreen/latin-700.css';
import './styles.css';
import {upgrade} from './storage.js';
import {App} from './App.jsx';

upgrade();
let page = <App />;
if (import.meta.env.DEV || import.meta.env.MODE === 'listening') {
  import('./room-link.css');
  if (new URLSearchParams(location.search).has('room')) {
    const Room = React.lazy(() => import('./ListeningRoom.jsx'));
    document.title = 'Listening room · Pangea Radio';
    page = <React.Suspense fallback={<main style={{color:'white'}}>Opening the listening room…</main>}><Room/></React.Suspense>;
  }
}
createRoot(document.getElementById('root')).render(<React.StrictMode>{page}</React.StrictMode>);
