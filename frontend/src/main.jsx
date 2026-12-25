import React from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import App from './App';
import './index.css';
import './visuals.css';
import './console.css';
import './futur.css';
import './holo.css';
import './stage.css';
import { installClickSfx } from './sfx';

installClickSfx();

// Ask for login every time the app is opened fresh (new tab / browser restarted).
// A page refresh in the same tab keeps you signed in.
if (!sessionStorage.getItem('ic-session-open')) {
  localStorage.removeItem('token');
  localStorage.removeItem('user');
}
sessionStorage.setItem('ic-session-open', '1');

ReactDOM.createRoot(document.getElementById('root')).render(
  // v7_startTransition: route changes render as a React transition, so building a
  // heavy page (charts) no longer blocks the sidebar / page animations from starting.
  <BrowserRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}><App /></BrowserRouter>
);
