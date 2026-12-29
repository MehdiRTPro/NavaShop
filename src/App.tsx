import React from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AuthProvider, useAuth } from './app/auth-context';
import { ThemeProvider } from './app/theme-context';
import { ToastProvider } from './components/ui/toast';
import { AdminShell } from './components/layout/AdminShell';
import { FullScreenLoader } from './components/ui/loading';
import { LiveNotificationsProvider } from './components/ui/LiveNotifications';

import { SetupPage } from './features/setup/SetupPage';
import { LoginPage } from './features/auth/LoginPage';
import { ProfilePage } from './features/auth/ProfilePage';
import { ForbiddenPage, NotFoundPage } from './features/auth/ErrorPages';
import { DashboardPage } from './features/dashboard/DashboardPage';
import { UsersPage } from './features/users/UsersPage';
import { RolesPage } from './features/rbac/RolesPage';
import { SettingsPage } from './features/settings/SettingsPage';
import { AuditPage } from './features/audit/AuditPage';
import { MediaPage } from './features/media/MediaPage';
import { BlogPostsPage } from './features/blog/BlogPostsPage';
import { BlogEditorPage } from './features/blog/BlogEditorPage';
import { BlogTaxonomiesPage } from './features/blog/BlogTaxonomiesPage';
import { BlogCommentsPage } from './features/blog/BlogCommentsPage';
import { ProductsPage } from './features/products/ProductsPage';
import { ProductEditorPage } from './features/products/ProductEditorPage';
import { CategoriesPage } from './features/categories/CategoriesPage';
import { AttributesPage } from './features/attributes/AttributesPage';
import { InventoryPage } from './features/inventory/InventoryPage';
import { OrdersPage } from './features/orders/OrdersPage';
import { OrderDetailPage } from './features/orders/OrderDetailPage';
import { CustomersPage } from './features/customers/CustomersPage';
import { CustomerDetailPage } from './features/customers/CustomerDetailPage';
import { CouponsPage } from './features/coupons/CouponsPage';
import { ShippingPage } from './features/shipping/ShippingPage';
import { TaxPage } from './features/tax/TaxPage';
import { ReportsPage } from './features/reports/ReportsPage';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 1,
      refetchOnWindowFocus: false,
    },
  },
});

function FullPageLoader() {
  return <FullScreenLoader />;
}

function ProtectedRoute({ permission, children }: { permission?: string; children: React.ReactNode }) {
  const { loading, installed, user, hasPermission } = useAuth();
  if (loading) return <FullPageLoader />;
  if (!installed) return <Navigate to="/setup" replace />;
  if (!user) return <Navigate to="/login" replace />;
  if (permission && !hasPermission(permission)) {
    return (
      <AdminShell>
        <ForbiddenPage />
      </AdminShell>
    );
  }
  return <AdminShell>{children}</AdminShell>;
}

function PublicAuthGate({ mode }: { mode: 'setup' | 'login' }) {
  const { loading, installed, user } = useAuth();
  if (loading) return <FullPageLoader />;
  if (mode === 'setup') {
    if (installed) return <Navigate to={user ? '/' : '/login'} replace />;
    return <SetupPage />;
  }
  if (!installed) return <Navigate to="/setup" replace />;
  if (user) return <Navigate to="/" replace />;
  return <LoginPage />;
}

export default function App() {
  return (
    <ThemeProvider>
      <QueryClientProvider client={queryClient}>
        <ToastProvider>
          <AuthProvider>
            <BrowserRouter>
            <LiveNotificationsProvider>
            <Routes>
              <Route path="/setup" element={<PublicAuthGate mode="setup" />} />
              <Route path="/login" element={<PublicAuthGate mode="login" />} />

              <Route
                path="/"
                element={
                  <ProtectedRoute permission="dashboard.view">
                    <DashboardPage />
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
              <Route
                path="/reports"
                element={
                  <ProtectedRoute permission="reports.view">
                    <ReportsPage />
                  </ProtectedRoute>
                }
              />

              {/* Store */}
              <Route
                path="/orders"
                element={
                  <ProtectedRoute permission="orders.view">
                    <OrdersPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/orders/:id"
                element={
                  <ProtectedRoute permission="orders.view">
                    <OrderDetailPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/products"
                element={
                  <ProtectedRoute permission="products.view">
                    <ProductsPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/products/new"
                element={
                  <ProtectedRoute permission="products.create">
                    <ProductEditorPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/products/:id"
                element={
                  <ProtectedRoute permission="products.view">
                    <ProductEditorPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/categories"
                element={
                  <ProtectedRoute permission="products.view">
                    <CategoriesPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/attributes"
                element={
                  <ProtectedRoute permission="products.view">
                    <AttributesPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/inventory"
                element={
                  <ProtectedRoute permission="inventory.view">
                    <InventoryPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/customers"
                element={
                  <ProtectedRoute permission="customers.view">
                    <CustomersPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/customers/:id"
                element={
                  <ProtectedRoute permission="customers.view">
                    <CustomerDetailPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/coupons"
                element={
                  <ProtectedRoute permission="coupons.manage">
                    <CouponsPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/shipping"
                element={
                  <ProtectedRoute permission="shipping.manage">
                    <ShippingPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/tax"
                element={
                  <ProtectedRoute permission="tax.manage">
                    <TaxPage />
                  </ProtectedRoute>
                }
              />

              {/* Blog & Media */}
              <Route
                path="/blog/posts"
                element={
                  <ProtectedRoute permission="blog.view">
                    <BlogPostsPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/blog/posts/new"
                element={
                  <ProtectedRoute permission="blog.create">
                    <BlogEditorPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/blog/posts/:id"
                element={
                  <ProtectedRoute permission="blog.view">
                    <BlogEditorPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/blog/taxonomies"
                element={
                  <ProtectedRoute permission="blog.view">
                    <BlogTaxonomiesPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/blog/comments"
                element={
                  <ProtectedRoute permission="blog.comments_moderate">
                    <BlogCommentsPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/media"
                element={
                  <ProtectedRoute permission="media.view">
                    <MediaPage />
                  </ProtectedRoute>
                }
              />

              {/* System & Security */}
              <Route
                path="/users"
                element={
                  <ProtectedRoute permission="users.view">
                    <UsersPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/roles"
                element={
                  <ProtectedRoute permission="roles.manage">
                    <RolesPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/settings"
                element={
                  <ProtectedRoute permission="settings.view">
                    <SettingsPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/audit"
                element={
                  <ProtectedRoute permission="audit.view">
                    <AuditPage />
                  </ProtectedRoute>
                }
              />

              <Route path="*" element={<NotFoundPage />} />
            </Routes>
            </LiveNotificationsProvider>
            </BrowserRouter>
          </AuthProvider>
        </ToastProvider>
      </QueryClientProvider>
    </ThemeProvider>
  );
}
