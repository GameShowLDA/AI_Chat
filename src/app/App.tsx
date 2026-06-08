import { Navigate, Route, Routes } from 'react-router-dom';
import { MainShell } from './layouts/MainShell';
import { IdePage } from '../pages/ide/IdePage';
import { ChatPage } from '../pages/chat/ChatPage';
import { ModelsPage } from '../pages/models/ModelsPage';
import { PromptsPage } from '../pages/prompts/PromptsPage';
import { SettingsPage } from '../pages/settings/SettingsPage';

export function App(): React.ReactElement {
  return (
    <Routes>
      <Route element={<MainShell />}>
        <Route index element={<Navigate to="/chat" replace />} />
        <Route path="/chat" element={<ChatPage />} />
        <Route path="/models" element={<ModelsPage />} />
        <Route path="/prompts" element={<PromptsPage />} />
        <Route path="/settings" element={<SettingsPage />} />
      </Route>
      <Route path="/ide" element={<IdePage />} />
      <Route path="*" element={<Navigate to="/chat" replace />} />
    </Routes>
  );
}
