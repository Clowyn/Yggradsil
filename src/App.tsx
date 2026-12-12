import { Suspense } from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { AuthProvider } from './contexts/AuthContext';
import { CampaignProvider } from './contexts/CampaignContext';
import { ProtectedRoute } from './components/layout/ProtectedRoute';
import { ArcaneLoadingFallback } from './components/common/ArcaneLoadingFallback';
import { ErrorBoundary } from './components/common/ErrorBoundary';
import { ArcaneToastContainer } from './components/common/ArcaneToast';
import { lazyWithRetry } from './lib/chunkLoadRecovery';

// Lazy-loaded layouts for initial bundle optimization
const AppLayout = lazyWithRetry(() => import('./components/layout/AppLayout').then(m => ({ default: m.AppLayout })));
const AdminLayout = lazyWithRetry(() => import('./components/admin/AdminLayout').then(m => ({ default: m.AdminLayout })));

// Lazy-loaded pages for route-based code-splitting
const LoginPage = lazyWithRetry(() => import('./pages/LoginPage').then(m => ({ default: m.LoginPage })));
const ResetPasswordPage = lazyWithRetry(() => import('./pages/ResetPasswordPage').then(m => ({ default: m.ResetPasswordPage })));
const DashboardPage = lazyWithRetry(() => import('./pages/DashboardPage').then(m => ({ default: m.DashboardPage })));
const CharacterPage = lazyWithRetry(() => import('./pages/CharacterPage').then(m => ({ default: m.CharacterPage })));
const CharactersManagePage = lazyWithRetry(() => import('./pages/CharactersManagePage').then(m => ({ default: m.CharactersManagePage })));
const SkillTreePage = lazyWithRetry(() => import('./pages/SkillTreePage').then(m => ({ default: m.SkillTreePage })));
const SpellTreePage = lazyWithRetry(() => import('./pages/SpellTreePage').then(m => ({ default: m.SpellTreePage })));
const MapPage = lazyWithRetry(() => import('./pages/MapPage').then(m => ({ default: m.MapPage })));
const InventoryPage = lazyWithRetry(() => import('./pages/InventoryPage').then(m => ({ default: m.InventoryPage })));
const ArenaPage = lazyWithRetry(() => import('./pages/ArenaPage').then(m => ({ default: m.ArenaPage })));
const FeedbackPage = lazyWithRetry(() => import('./pages/FeedbackPage').then(m => ({ default: m.FeedbackPage })));
const GMPage = lazyWithRetry(() => import('./pages/GMPage').then(m => ({ default: m.GMPage })));

// Admin Pages
const AdminDashboardPage = lazyWithRetry(() => import('./pages/admin/AdminDashboardPage').then(m => ({ default: m.AdminDashboardPage })));
const UsersPage = lazyWithRetry(() => import('./pages/admin/UsersPage').then(m => ({ default: m.UsersPage })));
const CharactersPage = lazyWithRetry(() => import('./pages/admin/CharactersPage').then(m => ({ default: m.CharactersPage })));
const CampaignsPage = lazyWithRetry(() => import('./pages/admin/CampaignsPage').then(m => ({ default: m.CampaignsPage })));
const ItemCatalogPage = lazyWithRetry(() => import('./pages/admin/ItemCatalogPage').then(m => ({ default: m.ItemCatalogPage })));
const LogsPage = lazyWithRetry(() => import('./pages/admin/LogsPage').then(m => ({ default: m.LogsPage })));

function PageFallback() {
  return <ArcaneLoadingFallback fullScreen message="COMMUNING WITH REALM..." subMessage="Attuning ancient grimoires & celestial alignments" />;
}

function App() {
  return (
    <ErrorBoundary>
      <BrowserRouter>
        <AuthProvider>
          <CampaignProvider>
            <ArcaneToastContainer />
            <Suspense fallback={<PageFallback />}>
              <Routes>
                <Route path="/login" element={<LoginPage />} />
                <Route path="/reset-password" element={<ResetPasswordPage />} />
                <Route path="/forgot-password" element={<Navigate to="/reset-password" replace />} />
                <Route path="/update-password" element={<Navigate to="/reset-password" replace />} />

                {/* Main App Routes with Persistent Shell */}
                <Route
                  element={
                    <ProtectedRoute>
                      <AppLayout />
                    </ProtectedRoute>
                  }
                >
                  <Route path="/" element={<DashboardPage />} />
                  <Route path="/dashboard" element={<DashboardPage />} />
                  <Route path="/character" element={<CharacterPage />} />
                  <Route path="/characters" element={<CharactersManagePage />} />
                  <Route path="/stat-tree" element={<SkillTreePage />} />
                  <Route path="/spells" element={<SpellTreePage />} />
                  <Route path="/map" element={<MapPage />} />
                  <Route path="/inventory" element={<InventoryPage />} />
                  <Route path="/arena" element={<ArenaPage />} />
                  <Route path="/feedback" element={<FeedbackPage />} />
                  <Route
                    path="/gm"
                    element={
                      <ProtectedRoute requireGM>
                        <GMPage />
                      </ProtectedRoute>
                    }
                  />
                </Route>

                {/* Domain Admin Routes with Persistent Admin Shell */}
                <Route
                  element={
                    <ProtectedRoute requireAdmin>
                      <AdminLayout />
                    </ProtectedRoute>
                  }
                >
                  <Route path="/admin" element={<AdminDashboardPage />} />
                  <Route path="/admin/users" element={<UsersPage />} />
                  <Route path="/admin/characters" element={<CharactersPage />} />
                  <Route path="/admin/campaigns" element={<CampaignsPage />} />
                  <Route path="/admin/items" element={<ItemCatalogPage />} />
                  <Route path="/admin/logs" element={<LogsPage />} />
                </Route>

                <Route path="*" element={<Navigate to="/" replace />} />
              </Routes>
            </Suspense>
          </CampaignProvider>
        </AuthProvider>
      </BrowserRouter>
    </ErrorBoundary>
  );
}

export default App;
