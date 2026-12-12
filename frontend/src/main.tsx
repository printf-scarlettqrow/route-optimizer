import React from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import App from './App';
import { loadCommunes } from './data/catalog';
import './styles.css';

// Commune names are read synchronously across the app, so they load first; a failure leaves
// the list empty and screens show commune codes until the next load.
void loadCommunes()
  .catch(() => undefined)
  .finally(() =>
    ReactDOM.createRoot(document.getElementById('root')!).render(
      <React.StrictMode>
        <BrowserRouter>
          <App />
        </BrowserRouter>
      </React.StrictMode>,
    ),
  );
