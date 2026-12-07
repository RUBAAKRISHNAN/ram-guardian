import { LayoutDashboard } from 'lucide-react';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { Brand } from '../components/common';
import { ToastProvider } from '../components/Toast';
import { IconButton } from '../components/ui';
import { openDashboard } from '../services/messaging';
import '../styles.css';
import { TabManager } from '../tab-manager/TabManager';

function SidePanel() {
  return (
    <div className="min-h-screen">
      <header className="sticky top-0 z-30 flex items-center justify-between border-b border-line bg-ink-950/85 bg-gradient-to-r from-accent/[0.07] via-transparent to-accent-violet/[0.07] px-3 py-2.5 backdrop-blur-xl">
        <Brand compact />
        <IconButton label="Open full dashboard" icon={<LayoutDashboard className="h-4 w-4" />} onClick={() => openDashboard('tabs')} />
      </header>
      <div className="p-3">
        <TabManager compact />
      </div>
    </div>
  );
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ToastProvider>
      <SidePanel />
    </ToastProvider>
  </StrictMode>,
);
