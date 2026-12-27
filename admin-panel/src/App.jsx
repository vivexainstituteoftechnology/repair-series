import { Suspense, lazy } from 'react'
import { LoaderCircle } from 'lucide-react'
import { Navigate, Route, Routes, useLocation } from 'react-router-dom'
import { Toaster } from 'sonner'
import { ErrorBoundary } from './components/ErrorBoundary'
import { AdminLayout } from './components/Layout'
import { DynamicFavicon } from './components/DynamicFavicon'
import { useApp } from './context/useApp'
import { LoginPage } from './pages/LoginPage'
import { canAccessPath, getDefaultRoute } from './utils/rbac'

const lazyNamed = (loader, name) =>
  lazy(() => loader().then((m) => ({ default: m[name] })))

const AdminUsersPage = lazyNamed(() => import('./pages/AdminUsersPage'), 'AdminUsersPage')
const AdditionalServicesPage = lazyNamed(() => import('./pages/AdditionalServicesPage'), 'AdditionalServicesPage')
const BookingsPage = lazyNamed(() => import('./pages/BookingsPage'), 'BookingsPage')
const CustomersPage = lazyNamed(() => import('./pages/CustomersPage'), 'CustomersPage')
const DashboardPage = lazyNamed(() => import('./pages/DashboardPage'), 'DashboardPage')
const ImportServicesPage = lazyNamed(() => import('./pages/ImportServicesPage'), 'ImportServicesPage')
const PlatformSettingsPage = lazyNamed(() => import('./pages/PlatformSettingsPage'), 'PlatformSettingsPage')
const SupportLegalPage = lazyNamed(() => import('./pages/SupportLegalPage'), 'SupportLegalPage')
const ServicesPage = lazyNamed(() => import('./pages/ServicesPage'), 'ServicesPage')
const ReviewsPage = lazyNamed(() => import('./pages/ReviewsPage'), 'ReviewsPage')
const TechniciansPage = lazyNamed(() => import('./pages/TechniciansPage'), 'TechniciansPage')
const BannersPage = lazyNamed(() => import('./pages/BannersPage'), 'BannersPage')
const HomeSectionsPage = lazyNamed(() => import('./pages/HomeSectionsPage'), 'HomeSectionsPage')
const PeakHoursPage = lazyNamed(() => import('./pages/PeakHoursPage'), 'PeakHoursPage')
const LocationHistoryPage = lazyNamed(() => import('./pages/LocationHistoryPage'), 'LocationHistoryPage')
const PausedJobsPage = lazyNamed(() => import('./pages/PausedJobsPage'), 'PausedJobsPage')
const SchedulingSettingsPage = lazyNamed(() => import('./pages/SchedulingSettingsPage'), 'SchedulingSettingsPage')
const CouponsPage = lazyNamed(() => import('./pages/CouponsPage'), 'CouponsPage')
const RevisitsPage = lazyNamed(() => import('./pages/RevisitsPage'), 'RevisitsPage')
const InvoicesPage = lazyNamed(() => import('./pages/InvoicesPage'), 'InvoicesPage')
const InvoiceSettingsPage = lazyNamed(() => import('./pages/InvoiceSettingsPage'), 'InvoiceSettingsPage')
const NotificationsPage = lazyNamed(() => import('./pages/NotificationsPage'), 'NotificationsPage')
const FinanceReportsPage = lazyNamed(() => import('./pages/FinanceReportsPage'), 'FinanceReportsPage')
const PartnerWalletsPage = lazyNamed(() => import('./pages/PartnerWalletsPage'), 'PartnerWalletsPage')
const ServiceAreasPage = lazyNamed(() => import('./pages/ServiceAreasPage'), 'ServiceAreasPage')
const WallPanelDesignsPage = lazyNamed(() => import('./pages/WallPanelDesignsPage'), 'WallPanelDesignsPage')
const WallPanelEmployeesPage = lazyNamed(() => import('./pages/WallPanelEmployeesPage'), 'WallPanelEmployeesPage')
const WallPanelBookingsPage = lazyNamed(() => import('./pages/WallPanelBookingsPage'), 'WallPanelBookingsPage')
const WallPanelMyJobsPage = lazyNamed(() => import('./pages/WallPanelMyJobsPage'), 'WallPanelMyJobsPage')
const SupportChatPage = lazyNamed(() => import('./pages/SupportChatPage'), 'SupportChatPage')

function RouteFallback() {
  return (
    <div className="flex min-h-[260px] items-center justify-center">
      <div className="flex flex-col items-center gap-2.5">
        <LoaderCircle className="size-7 animate-spin text-primary-600" />
        <p className="text-xs font-semibold text-slate-500">Loading module…</p>
      </div>
    </div>
  )
}

function ProtectedRoute({ children }) {
  const { session, authLoading } = useApp()
  const { pathname } = useLocation()

  if (authLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F8FAFC] dark:bg-[#0B0F19]">
        <div className="flex flex-col items-center gap-3">
          <LoaderCircle className="size-9 animate-spin text-primary-600" />
          <p className="text-xs font-semibold text-slate-500">Authorizing session...</p>
        </div>
      </div>
    )
  }

  if (!session) return <Navigate to="/login" replace />
  if (!canAccessPath(session.role, pathname)) {
    return <Navigate to={getDefaultRoute(session.role)} replace />
  }
  return (
    <AdminLayout>
      <ErrorBoundary>
        <Suspense fallback={<RouteFallback />}>{children}</Suspense>
      </ErrorBoundary>
    </AdminLayout>
  )
}

function RoleAwareRedirect() {
  const { session, authLoading } = useApp()
  if (authLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F8FAFC] dark:bg-[#0B0F19]">
        <div className="flex flex-col items-center gap-3">
          <LoaderCircle className="size-9 animate-spin text-primary-600" />
          <p className="text-xs font-semibold text-slate-500">Loading session...</p>
        </div>
      </div>
    )
  }
  if (!session) return <Navigate to="/login" replace />
  return <Navigate to={getDefaultRoute(session.role)} replace />
}

function App() {
  return (
    <>
      <DynamicFavicon />
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route
          path="/"
          element={
            <ProtectedRoute>
              <DashboardPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/customers"
          element={
            <ProtectedRoute>
              <CustomersPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/technicians"
          element={
            <ProtectedRoute>
              <TechniciansPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/bookings"
          element={
            <ProtectedRoute>
              <ErrorBoundary>
                <BookingsPage />
              </ErrorBoundary>
            </ProtectedRoute>
          }
        />
        <Route
          path="/services"
          element={
            <ProtectedRoute>
              <ServicesPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/reviews"
          element={
            <ProtectedRoute>
              <ReviewsPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/coming-soon-services"
          element={<Navigate to="/services" replace />}
        />
        <Route
          path="/additional-services"
          element={
            <ProtectedRoute>
              <AdditionalServicesPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/import-services"
          element={
            <ProtectedRoute>
              <ImportServicesPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/platform-settings"
          element={
            <ProtectedRoute>
              <PlatformSettingsPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/support-legal"
          element={
            <ProtectedRoute>
              <SupportLegalPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/banners"
          element={
            <ProtectedRoute>
              <BannersPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/home-sections"
          element={
            <ProtectedRoute>
              <HomeSectionsPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/offers"
          element={<Navigate to="/banners" replace />}
        />
        <Route
          path="/peak-hours"
          element={
            <ProtectedRoute>
              <PeakHoursPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/location-history"
          element={
            <ProtectedRoute>
              <LocationHistoryPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/paused-jobs"
          element={
            <ProtectedRoute>
              <PausedJobsPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/scheduling-settings"
          element={
            <ProtectedRoute>
              <SchedulingSettingsPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/coupons"
          element={
            <ProtectedRoute>
              <CouponsPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/notifications"
          element={
            <ProtectedRoute>
              <NotificationsPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/finance-reports"
          element={
            <ProtectedRoute>
              <FinanceReportsPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/partner-wallets"
          element={
            <ProtectedRoute>
              <PartnerWalletsPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/service-areas"
          element={
            <ProtectedRoute>
              <ServiceAreasPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/revisits"
          element={
            <ProtectedRoute>
              <RevisitsPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/invoices"
          element={
            <ProtectedRoute>
              <InvoicesPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/invoice-settings"
          element={
            <ProtectedRoute>
              <InvoiceSettingsPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/users"
          element={
            <ProtectedRoute>
              <AdminUsersPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/wall-panel/designs"
          element={
            <ProtectedRoute>
              <WallPanelDesignsPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/wall-panel/employees"
          element={
            <ProtectedRoute>
              <WallPanelEmployeesPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/wall-panel/bookings"
          element={
            <ProtectedRoute>
              <WallPanelBookingsPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/wall-panel/my-jobs"
          element={
            <ProtectedRoute>
              <WallPanelMyJobsPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/support-chat"
          element={
            <ProtectedRoute>
              <SupportChatPage />
            </ProtectedRoute>
          }
        />
        <Route path="*" element={<RoleAwareRedirect />} />
      </Routes>
      <Toaster richColors position="top-right" closeButton />
    </>
  )
}

export default App
