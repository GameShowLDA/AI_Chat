/* eslint-disable react-refresh/only-export-components */
import React from 'react';
import ReactDOM from 'react-dom/client';
import { QueryClientProvider } from '@tanstack/react-query';
import { ConfigProvider, theme } from 'antd';
import ruRU from 'antd/locale/ru_RU';
import { BrowserRouter } from 'react-router-dom';
import { App } from './App';
import { queryClient } from './providers/queryClient';
import { ErrorBoundary } from '../shared/ui/ErrorBoundary';
import { StartupGate } from '../shared/ui/StartupGate';
import { useSettingsStore } from '../store/settingsStore';
import { PermissionDialogProvider } from '../shared/hooks/usePermissionDialog';
import './styles.css';

function Root(): React.ReactElement {
  const currentTheme = useSettingsStore((state) => state.settings.theme);
  const isDark = currentTheme === 'dark';

  return (
    <React.StrictMode>
      <ConfigProvider
        locale={ruRU}
        theme={{
          algorithm: isDark ? theme.darkAlgorithm : theme.defaultAlgorithm,
          token: {
            colorPrimary: '#5b8cff',
            borderRadius: 8,
            fontFamily:
              'Inter, -apple-system, BlinkMacSystemFont, "SF Pro Display", "Segoe UI", sans-serif'
          },
          components: {
            Layout: { bodyBg: 'transparent', siderBg: 'transparent' },
            Button: { controlHeight: 38 },
            Card: { borderRadiusLG: 8 },
            Input: { borderRadius: 8 }
          }
        }}
        >
        <BrowserRouter>
          <QueryClientProvider client={queryClient}>
            <PermissionDialogProvider>
              <ErrorBoundary>
                <StartupGate>
                  <App />
                </StartupGate>
              </ErrorBoundary>
            </PermissionDialogProvider>
          </QueryClientProvider>
        </BrowserRouter>
      </ConfigProvider>
    </React.StrictMode>
  );
}

ReactDOM.createRoot(document.getElementById('root') as HTMLElement).render(<Root />);
