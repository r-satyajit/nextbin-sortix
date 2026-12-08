import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { MODULE_NAV_ITEMS } from './auth/rbac';
import { ProtectedRoute } from './components/auth/ProtectedRoute';
import { AuthProvider } from './context/AuthContext';
import { TelemetryProvider } from './context/TelemetryContext';
import { ThemeProvider } from './context/ThemeContext';
import { ControlPage } from './pages/ControlPage';
import { DisputesPage } from './pages/DisputesPage';
import { EconomicsPage } from './pages/EconomicsPage';
import { EmployeesPage } from './pages/EmployeesPage';
import { FleetPage } from './pages/FleetPage';
import { HomePage } from './pages/HomePage';
import { LoginPage } from './pages/LoginPage';
import { PrivacyPage } from './pages/PrivacyPage';
import { ProfilePage } from './pages/ProfilePage';
import { TermsPage } from './pages/TermsPage';
import { VisionPage } from './pages/VisionPage';

export function App() {
  return (
    <ThemeProvider>
      <AuthProvider>
        <TelemetryProvider>
          <BrowserRouter>
            <Routes>
              <Route path="/login" element={<LoginPage />} />
              <Route path="/terms" element={<TermsPage />} />
              <Route path="/privacy" element={<PrivacyPage />} />

              <Route
                path="/"
                element={
                  <ProtectedRoute>
                    <HomePage />
                  </ProtectedRoute>
                }
              />

              <Route
                path="/profile"
                element={
                  <ProtectedRoute>
                    <ProfilePage />
                  </ProtectedRoute>
                }
              />

              {MODULE_NAV_ITEMS.map((item) => (
                <Route
                  key={item.id}
                  path={item.path}
                  element={
                    <ProtectedRoute allowedRoles={item.allowedRoles}>
                      {item.id === 'fleet' ? (
                        <FleetPage />
                      ) : item.id === 'control' ? (
                        <ControlPage />
                      ) : item.id === 'vision' ? (
                        <VisionPage />
                      ) : item.id === 'disputes' ? (
                        <DisputesPage />
                      ) : item.id === 'economics' ? (
                        <EconomicsPage />
                      ) : (
                        <EmployeesPage />
                      )}
                    </ProtectedRoute>
                  }
                />
              ))}

              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </BrowserRouter>
        </TelemetryProvider>
      </AuthProvider>
    </ThemeProvider>
  );
}

export default App;
