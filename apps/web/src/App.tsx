import { Route, Routes } from 'react-router';
import { RequireAuth } from './components/RequireAuth.js';
import { ChatPage } from './pages/ChatPage.js';
import { LandingPage } from './pages/LandingPage.js';
import { LoginPage } from './pages/LoginPage.js';
import { NotFoundPage } from './pages/NotFoundPage.js';
import { PasswordPage } from './pages/PasswordPage.js';
import { RegisterPage } from './pages/RegisterPage.js';
import { RegisterSuccessPage } from './pages/RegisterSuccessPage.js';
import { RecoveryPage } from './pages/RecoveryPage.js';
import { DownloadAppPage } from './pages/DownloadAppPage.js';
import { InstallHelpPage } from './pages/InstallHelpPage.js';
import { SettingsPage } from './pages/SettingsPage.js';

export function App() {
  return (
    <Routes>
      <Route path="/" element={<LandingPage />} />
      <Route path="/install-help" element={<InstallHelpPage />} />
      <Route path="/download" element={<DownloadAppPage />} />
      <Route path="/login" element={<LoginPage />} />
      <Route path="/register" element={<RegisterPage />} />
      <Route path="/register/success" element={<RegisterSuccessPage />} />
      <Route path="/chat/recover" element={<RecoveryPage />} />
      <Route path="/recovery" element={<RecoveryPage />} />
      <Route
        path="/chat"
        element={
          <RequireAuth>
            <ChatPage />
          </RequireAuth>
        }
      />
      <Route
        path="/settings"
        element={
          <RequireAuth>
            <SettingsPage />
          </RequireAuth>
        }
      />
      <Route
        path="/settings/password"
        element={
          <RequireAuth>
            <PasswordPage />
          </RequireAuth>
        }
      />
      <Route path="*" element={<NotFoundPage />} />
    </Routes>
  );
}
