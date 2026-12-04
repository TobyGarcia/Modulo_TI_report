import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App.jsx';
import PwaUpdatePrompt from './components/PwaUpdatePrompt.jsx';
import { DialogProvider } from './components/ui/DialogProvider.jsx';
import './index.css';
import { configureApiBaseUrl } from './utils/apiBaseUrl.js';
import TicketChatProvider from './components/pwa/TicketChatProvider';

configureApiBaseUrl();

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <DialogProvider>
      <TicketChatProvider><App /></TicketChatProvider>
      <PwaUpdatePrompt />
    </DialogProvider>
  </React.StrictMode>,
);
