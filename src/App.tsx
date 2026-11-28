/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */
import React, { useEffect, useState } from 'react';
import { StoreProvider, useStore } from './context/StoreContext';
import { StoreLayout } from './components/StoreLayout';
import { OilDropLoader } from './components/SignatureAnimations';
import { ErrorState, ToastViewport } from './components/UI';
import { ErrorBoundary } from './components/ErrorBoundary';
import { SeoManager } from './components/SeoManager';

import { HomePage } from './pages/store/HomePage';
import { ProductDetailPage, ShopPage } from './pages/store/ShopAndProductPages';
import { CheckoutPage, OrderSuccessPage, TrackOrderPage } from './pages/store/CheckoutAndTrackingPages';
import { AccountPage, LoginPage } from './pages/store/AccountAndAuthPages';
import { CompareOilsPage, ProgrammaticOilLandingPage } from './pages/store/SeoLandingPages';
import {
  AboutPage,
  AuraDropsPage,
  BlogPage,
  ContactPage,
  MaintenancePage,
  NotFoundPage,
  OffersPage,
  OfflinePage,
  OurProcessPage,
  PoliciesPage,
  WholesalePage,
} from './pages/store/ContentAndLabPages';

import { AdminProvider, useAdmin } from './pages/admin/AdminContext';
import { AdminLoginGate } from './pages/admin/AdminLoginGate';
import { AdminShell } from './pages/admin/AdminShell';
import { AdminDashboard, AdminOrders } from './pages/admin/AdminDashboardAndOrders';
import { AdminCustomersCRM, AdminProducts, AdminStockAndBatches } from './pages/admin/AdminCatalogAndCustomers';
import {
  AdminReports,
  AdminSettingsAndBackup,
  AdminStaffAndAudit,
} from './pages/admin/AdminPromotionsAndSystem';

const VALID_ADMIN_SECTIONS = new Set([
  'dashboard',
  'orders',
  'products',
  'stock',
  'customers',
  'reports',
  'staff',
  'settings',
]);

const AdminRouter: React.FC = () => {
  const { currentPath, navigate, toasts, dismissToast } = useStore();
  const { authStatus, loading, can } = useAdmin();

  const resolveSection = (path: string) => {
    const sub = path.replace(/^\/admin\/?/, '').split('/')[0] || 'dashboard';
    return VALID_ADMIN_SECTIONS.has(sub) ? sub : 'dashboard';
  };

  const [section, setSection] = useState(() => resolveSection(currentPath));

  useEffect(() => {
    setSection(resolveSection(currentPath));
  }, [currentPath]);

  const selectSection = (s: string) => {
    const clean = VALID_ADMIN_SECTIONS.has(s) ? s : 'dashboard';
    setSection(clean);
    navigate(clean === 'dashboard' ? '/admin' : `/admin/${clean}`);
  };

  if (authStatus === 'checking') {
    return (
      <div className="min-h-screen bg-[#FFF6DE] flex items-center justify-center">
        <OilDropLoader label="Verifying single-admin lock..." />
      </div>
    );
  }

  if (authStatus !== 'authenticated') {
    return (
      <>
        <AdminLoginGate />
        <ToastViewport toasts={toasts} onDismiss={dismissToast} />
      </>
    );
  }

  if (loading) {
    return (
      <div className="min-h-screen bg-[#FFF6DE] flex items-center justify-center">
        <OilDropLoader label="Opening Aura Admin..." />
      </div>
    );
  }

  return (
    <>
      <AdminShell activeSection={section} onSelectSection={selectSection}>
        {section === 'dashboard' && <AdminDashboard onNavigateSection={selectSection} />}
        {section === 'orders' && (can('orders') ? <AdminOrders /> : <AdminDashboard onNavigateSection={selectSection} />)}
        {section === 'products' && <AdminProducts />}
        {section === 'stock' && (can('stock') ? <AdminStockAndBatches /> : <AdminDashboard onNavigateSection={selectSection} />)}
        {section === 'customers' && (can('customers') ? <AdminCustomersCRM /> : <AdminDashboard onNavigateSection={selectSection} />)}
        {section === 'reports' && (can('reports') ? <AdminReports /> : <AdminDashboard onNavigateSection={selectSection} />)}
        {section === 'staff' && (can('staff') ? <AdminStaffAndAudit /> : <AdminDashboard onNavigateSection={selectSection} />)}
        {section === 'settings' && (can('settings') ? <AdminSettingsAndBackup /> : <AdminDashboard onNavigateSection={selectSection} />)}
      </AdminShell>
      <ToastViewport toasts={toasts} onDismiss={dismissToast} />
    </>
  );
};

const AppContent: React.FC = () => {
  const { currentPath, siteConfig, error, refreshStore } = useStore();

  if (currentPath.startsWith('/admin')) {
    return (
      <AdminProvider>
        <AdminRouter />
      </AdminProvider>
    );
  }

  if (error) {
    return (
      <StoreLayout>
        <div className="max-w-xl mx-auto px-4 py-16">
          <ErrorState title="Could not reach Aura Mill server" message={error} onRetry={refreshStore} />
        </div>
      </StoreLayout>
    );
  }

  if (siteConfig?.maintenanceMode && currentPath !== '/maintenance') {
    return (
      <StoreLayout>
        <MaintenancePage expectedTime={siteConfig.maintenanceExpectedTime} />
      </StoreLayout>
    );
  }

  const renderCustomerPage = () => {
    const path = currentPath.split('?')[0];
    if (path === '/' || path === '') return <HomePage />;
    if (path === '/shop') return <ShopPage />;
    if (path === '/compare') return <CompareOilsPage />;
    if (path.startsWith('/oils/')) return <ProgrammaticOilLandingPage slug={path.replace('/oils/', '')} />;
    if (path.startsWith('/product/')) return <ProductDetailPage slug={path.replace('/product/', '')} />;
    if (path === '/checkout') return <CheckoutPage />;
    if (path.startsWith('/order-success/')) return <OrderSuccessPage orderNumber={path.replace('/order-success/', '')} />;
    if (path === '/track') return <TrackOrderPage />;
    if (path === '/login') return <LoginPage />;
    if (path === '/account') return <AccountPage />;
    if (path === '/offers') return <OffersPage />;
    if (path === '/aura-drops') return <AuraDropsPage />;
    if (path === '/about') return <AboutPage />;
    if (path === '/our-process') return <OurProcessPage />;
    if (path === '/wholesale') return <WholesalePage />;
    if (path === '/blog') return <BlogPage />;
    if (path === '/contact') return <ContactPage />;
    if (path === '/policies') return <PoliciesPage />;
    if (path === '/maintenance') return <MaintenancePage expectedTime={siteConfig?.maintenanceExpectedTime} />;
    if (path === '/offline') return <OfflinePage />;
    return <NotFoundPage />;
  };

  return <StoreLayout>{renderCustomerPage()}</StoreLayout>;
};

export default function App() {
  const [gmpQuotaExceeded, setGmpQuotaExceeded] = useState(false);

  useEffect(() => {
    const handler = () => setGmpQuotaExceeded(true);
    window.addEventListener('gmp-quota-exceeded', handler);
    return () => window.removeEventListener('gmp-quota-exceeded', handler);
  }, []);

  return (
    <ErrorBoundary>
      <StoreProvider>
        {gmpQuotaExceeded && (
          <div
            role="alert"
            className="sticky top-0 z-50 bg-amber-100 border-b-2 border-amber-500 text-amber-950 px-4 py-2.5 text-sm font-semibold flex flex-wrap items-center justify-center gap-2 text-center shadow-sm"
          >
            <span>Google Maps demo quota exceeded for this session.</span>
            <a
              href="https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
              target="_blank"
              rel="noopener noreferrer"
              className="underline font-bold text-amber-900 hover:text-amber-800"
            >
              View quota guidance & upgrade options
            </a>
          </div>
        )}
        <SeoManager />
        <AppContent />
      </StoreProvider>
    </ErrorBoundary>
  );
}
