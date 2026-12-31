import { Navigate, Outlet, Route, Routes, useLocation } from 'react-router-dom'
import { Loader2 } from 'lucide-react'
import { AuthProvider, useAuth } from './components/AuthContext'
import { ToastProvider } from './components/Toast'
import { OutboxProvider } from './components/OutboxContext'
import Layout from './components/Layout'
import LoginPage from './pages/LoginPage'
import DashboardPage from './pages/DashboardPage'
import RecipesPage from './pages/RecipesPage'
import BrewsPage from './pages/BrewsPage'
import BrewDetailPage from './pages/BrewDetailPage'
import FermentationPage from './pages/FermentationPage'
import TanksPage from './pages/TanksPage'
import KegsPage from './pages/KegsPage'
import InventoryPage from './pages/InventoryPage'
import TaxBookPage from './pages/TaxBookPage'
import LabelsPage from './pages/LabelsPage'
import CustomersPage from './pages/CustomersPage'
import DeliveriesPage from './pages/DeliveriesPage'
import InvoicesPage from './pages/InvoicesPage'
import TastingsPage from './pages/TastingsPage'
import SettingsPage from './pages/SettingsPage'
import TracePage from './pages/TracePage'

function FullPageLoading() {
  return (
    <div className="login-page">
      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 10 }}>
        <Loader2 size={28} className="spin" aria-hidden="true" />
        <span className="small muted">Lade BrauKlar …</span>
      </div>
    </div>
  )
}

function ProtectedShell() {
  const { user, loading } = useAuth()
  const location = useLocation()

  if (loading) return <FullPageLoading />
  if (!user) return <Navigate to="/login" state={{ from: location.pathname + location.search }} replace />
  return (
    <OutboxProvider>
      <Layout />
    </OutboxProvider>
  )
}

export default function App() {
  return (
    <ToastProvider>
      <AuthProvider>
        <Routes>
          <Route path="/login" element={<LoginPage />} />
          <Route path="/trace/:token" element={<TracePage />} />
          <Route element={<ProtectedShell />}>
            <Route path="/" element={<DashboardPage />} />
            <Route path="/rezepte" element={<RecipesPage />} />
            <Route path="/sude" element={<BrewsPage />} />
            <Route path="/sude/:id" element={<BrewDetailPage />} />
            <Route path="/gaerung" element={<FermentationPage />} />
            <Route path="/tanks" element={<TanksPage />} />
            <Route path="/abfuellung" element={<KegsPage />} />
            <Route path="/rohstoffe" element={<InventoryPage />} />
            <Route path="/biersteuer" element={<TaxBookPage />} />
            <Route path="/kunden" element={<CustomersPage />} />
            <Route path="/lieferungen" element={<DeliveriesPage />} />
            <Route path="/rechnungen" element={<InvoicesPage />} />
            <Route path="/etiketten" element={<LabelsPage />} />
            <Route path="/verkostung" element={<TastingsPage />} />
            <Route path="/einstellungen" element={<SettingsPage />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Route>
        </Routes>
      </AuthProvider>
    </ToastProvider>
  )
}

export { Outlet }
