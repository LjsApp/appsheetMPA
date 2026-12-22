import { Suspense, lazy } from 'react';
import { Routes, Route, useLocation } from 'react-router-dom';
import MainLayout from './layouts/MainLayout';
import ProtectedRoute from './components/ProtectedRoute';
import MobileLifecycle from './components/MobileLifecycle';
import ErrorBoundary from './components/ErrorBoundary';

const Login = lazy(() => import('./pages/Login'));
const Setup = lazy(() => import('./pages/Setup'));
const Dashboard = lazy(() => import('./pages/Dashboard'));
const Customers = lazy(() => import('./pages/Customers'));
const Vendors = lazy(() => import('./pages/Vendors'));
const Products = lazy(() => import('./pages/Products'));
const Inquiries = lazy(() => import('./pages/Inquiries'));
const Neracas = lazy(() => import('./pages/Neracas'));
const NeracaDetail = lazy(() => import('./pages/NeracaDetail'));
const Sourcing = lazy(() => import('./pages/Sourcing'));
const Pricing = lazy(() => import('./pages/Pricing'));
const Quotations = lazy(() => import('./pages/Quotations'));
const QuotationDetail = lazy(() => import('./pages/QuotationDetail'));
const PurchaseOrders = lazy(() => import('./pages/PurchaseOrders'));
const PODetail = lazy(() => import('./pages/PODetail'));
const POInList = lazy(() => import('./pages/POInList'));
const SuratJalan = lazy(() => import('./pages/SuratJalan'));
const SuratJalanDetail = lazy(() => import('./pages/SuratJalanDetail'));
const Invoices = lazy(() => import('./pages/Invoices'));
const InvoiceDetail = lazy(() => import('./pages/InvoiceDetail'));
const InternalLetters = lazy(() => import('./pages/InternalLetters'));
const InternalLetterDetail = lazy(() => import('./pages/InternalLetterDetail'));
const CompanySettings = lazy(() => import('./pages/CompanySettings'));
const Users = lazy(() => import('./pages/Users'));
const Roles = lazy(() => import('./pages/Roles'));
const DocumentSettings = lazy(() => import('./pages/DocumentSettings'));
const AuditLogs = lazy(() => import('./pages/AuditLogs'));
const Verifikasi = lazy(() => import('./pages/Verifikasi'));
const BelanjaDapur = lazy(() => import('./pages/BelanjaDapur'));
const BelanjaProyek = lazy(() => import('./pages/BelanjaProyek'));

const Placeholder = ({ title }: { title: string }) => (
  <div>
    <h1 className="text-2xl font-bold mb-4">{title}</h1>
    <p className="text-gray-500">Work in progress...</p>
  </div>
);

const PageFallback = () => (
  <div className="flex items-center justify-center h-screen">
    <div className="h-8 w-8 animate-spin rounded-full border-4 border-gray-300 border-t-gray-800" />
  </div>
);

function App() {
  const location = useLocation();
  return (
    <>
      <MobileLifecycle />
      {/* Reset boundary saat berpindah halaman agar error di satu halaman
          tidak mengunci seluruh aplikasi. */}
      <ErrorBoundary key={location.pathname}>
        <Suspense fallback={<PageFallback />}>
          <Routes>
        <Route path="/setup" element={<Setup />} />
        <Route path="/login" element={<Login />} />
        <Route element={<ProtectedRoute />}>
          <Route path="/" element={<MainLayout />}>
            <Route index element={<Dashboard />} />
            <Route path="customers" element={<Customers />} />
            <Route path="vendors" element={<Vendors />} />
            <Route path="products" element={<Products />} />
            <Route path="inquiries" element={<Inquiries />} />
            <Route path="neraca" element={<Neracas />} />
            <Route path="neraca/:inquiryId/:neracaId" element={<NeracaDetail />} />
            <Route path="sourcing" element={<Sourcing />} />
            <Route path="pricing" element={<Pricing />} />
            <Route path="quotations" element={<Quotations />} />
            <Route path="quotations/:quotationId" element={<QuotationDetail />} />
            <Route path="po" element={<PurchaseOrders />} />
            <Route path="po/:poId" element={<PODetail />} />
            <Route path="po-in" element={<POInList />} />
            <Route path="surat-jalan" element={<SuratJalan />} />
            <Route path="surat-jalan/:id" element={<SuratJalanDetail />} />
            <Route path="invoices" element={<Invoices />} />
            <Route path="verifikasi" element={<Verifikasi />} />
            <Route path="invoices/:id" element={<InvoiceDetail />} />
            <Route path="belanja-dapur" element={<BelanjaDapur />} />
            <Route path="belanja-proyek" element={<BelanjaProyek />} />
            <Route path="internal-letters" element={<InternalLetters />} />
            <Route path="internal-letters/:id" element={<InternalLetterDetail />} />
            <Route path="settings/company" element={<CompanySettings />} />
            <Route path="settings/users" element={<Users />} />
            <Route path="settings/roles" element={<Roles />} />
            <Route path="settings/documents" element={<DocumentSettings />} />
            <Route path="settings/audit-logs" element={<AuditLogs />} />
            <Route path="*" element={<Placeholder title="Coming Soon" />} />
          </Route>
        </Route>
      </Routes>
      </Suspense>
      </ErrorBoundary>
    </>
  );
}

export default App;
