import { Navigate, Route, Routes } from 'react-router';
import { SystemStatusPage } from './pages/SystemStatusPage.js';

export function App() {
  return (
    <Routes>
      <Route path="/" element={<SystemStatusPage />} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
