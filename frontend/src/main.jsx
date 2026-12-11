import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App.jsx';
import PwaUpdatePrompt from './components/PwaUpdatePrompt.jsx';
import { DialogProvider } from './components/ui/DialogProvider.jsx';
import './index.css';
import { configureApiBaseUrl } from './utils/apiBaseUrl.js';
import TicketChatProvider from './components/pwa/TicketChatProvider';
import { ThemeProvider } from './hooks/useTheme.jsx';

configureApiBaseUrl();

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <ThemeProvider>
      <DialogProvider>
        <TicketChatProvider><App /></TicketChatProvider>
        <PwaUpdatePrompt />
      </DialogProvider>
    </ThemeProvider>
  </React.StrictMode>,
);
