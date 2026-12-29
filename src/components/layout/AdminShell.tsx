import React, { useState } from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import {
  BarChart3,
  Boxes,
  FileText,
  FolderTree,
  Image as ImageIcon,
  LayoutDashboard,
  LogOut,
  Menu,
  MessageSquare,
  Package,
  Percent,
  Receipt,
  Settings,
  Shield,
  ShieldAlert,
  ShoppingBag,
  Sliders,
  Truck,
  UserCog,
  Users,
  X,
} from 'lucide-react';
import { useAuth } from '../../app/auth-context';
import { ThemeToggleButton } from '../../app/theme-context';
import { TopFetchProgressBar } from '../ui/loading';
import { NotificationHeaderControls } from '../ui/LiveNotifications';
import { Button } from '../ui/primitives';

interface NavItem {
  to: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  permission?: string;
}

interface NavGroup {
  title: string;
  items: NavItem[];
}

const NAV_GROUPS: NavGroup[] = [
  {
    title: 'نمای کلی',
    items: [
      { to: '/', label: 'داشبورد', icon: LayoutDashboard, permission: 'dashboard.view' },
      { to: '/reports', label: 'گزارش‌های فروش', icon: BarChart3, permission: 'reports.view' },
    ],
  },
  {
    title: 'فروشگاه',
    items: [
      { to: '/orders', label: 'سفارش‌ها', icon: ShoppingBag, permission: 'orders.view' },
      { to: '/products', label: 'محصولات', icon: Package, permission: 'products.view' },
      { to: '/categories', label: 'دسته‌بندی‌ها', icon: FolderTree, permission: 'products.view' },
      { to: '/attributes', label: 'ویژگی‌های کالا', icon: Sliders, permission: 'products.view' },
      { to: '/inventory', label: 'موجودی انبار', icon: Boxes, permission: 'inventory.view' },
      { to: '/customers', label: 'مشتریان', icon: Users, permission: 'customers.view' },
      { to: '/coupons', label: 'کدهای تخفیف', icon: Percent, permission: 'coupons.manage' },
      { to: '/shipping', label: 'حمل‌ونقل', icon: Truck, permission: 'shipping.manage' },
      { to: '/tax', label: 'مالیات', icon: Receipt, permission: 'tax.manage' },
    ],
  },
  {
    title: 'وبلاگ و رسانه',
    items: [
      { to: '/blog/posts', label: 'نوشته‌های وبلاگ', icon: FileText, permission: 'blog.view' },
      { to: '/blog/taxonomies', label: 'دسته و برچسب وبلاگ', icon: FolderTree, permission: 'blog.view' },
      { to: '/blog/comments', label: 'دیدگاه‌ها', icon: MessageSquare, permission: 'blog.comments_moderate' },
      { to: '/media', label: 'کتابخانه رسانه', icon: ImageIcon, permission: 'media.view' },
    ],
  },
  {
    title: 'سامانه و امنیت',
    items: [
      { to: '/users', label: 'کارکنان', icon: UserCog, permission: 'users.view' },
      { to: '/roles', label: 'نقش‌ها و دسترسی‌ها', icon: Shield, permission: 'roles.manage' },
      { to: '/settings', label: 'تنظیمات فروشگاه', icon: Settings, permission: 'settings.view' },
      { to: '/audit', label: 'گزارش ممیزی', icon: ShieldAlert, permission: 'audit.view' },
    ],
  },
];

const ROUTE_TITLES: Record<string, string> = {
  '/': 'داشبورد',
  '/reports': 'گزارش‌های فروش',
  '/orders': 'سفارش‌ها',
  '/products': 'محصولات',
  '/categories': 'دسته‌بندی‌های فروشگاه',
  '/attributes': 'ویژگی‌های کالا',
  '/inventory': 'موجودی انبار',
  '/customers': 'مشتریان',
  '/coupons': 'کدهای تخفیف',
  '/shipping': 'مناطق و روش‌های ارسال',
  '/tax': 'تنظیمات مالیات',
  '/blog/posts': 'نوشته‌های وبلاگ',
  '/blog/taxonomies': 'دسته‌بندی و برچسب وبلاگ',
  '/blog/comments': 'مدیریت دیدگاه‌ها',
  '/media': 'کتابخانه رسانه',
  '/users': 'مدیریت کارکنان',
  '/roles': 'نقش‌ها و ماتریس دسترسی',
  '/settings': 'تنظیمات فروشگاه',
  '/audit': 'گزارش ممیزی امنیتی',
  '/profile': 'امنیت حساب کاربری',
};

export function AdminShell({ children }: { children: React.ReactNode }) {
  const { user, settings, hasPermission, logout } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const [mobileOpen, setMobileOpen] = useState(false);

  const currentTitle =
    Object.entries(ROUTE_TITLES).find(([path]) =>
      path === '/' ? location.pathname === '/' : location.pathname.startsWith(path),
    )?.[1] || 'پنل مدیریت';

  const handleLogout = async () => {
    await logout();
    navigate('/login');
  };

  const sidebarContent = (
    <div className="flex flex-col h-full bg-white dark:bg-slate-900 border-l border-slate-200 dark:border-slate-800">
      <div className="h-16 shrink-0 px-5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
        <Link to="/" className="text-base font-bold text-slate-900 dark:text-slate-50 whitespace-nowrap truncate">
          {settings.store_name}
        </Link>
        <button
          type="button"
          className="lg:hidden p-1.5 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100"
          onClick={() => setMobileOpen(false)}
          aria-label="بستن منو"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      <nav className="flex-1 min-h-0 overflow-y-auto px-3 py-4 space-y-6">
        {NAV_GROUPS.map((group) => {
          const visibleItems = group.items.filter((it) => !it.permission || hasPermission(it.permission));
          if (visibleItems.length === 0) return null;
          return (
            <div key={group.title} className="space-y-1">
              <p className="px-3 text-xs font-medium text-slate-400 dark:text-slate-400">{group.title}</p>
              {visibleItems.map((item) => {
                const Icon = item.icon;
                return (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    end={item.to === '/'}
                    onClick={() => setMobileOpen(false)}
                    className={({ isActive }) =>
                      `flex items-center gap-2.5 px-3 py-2 text-sm rounded-lg transition-colors whitespace-nowrap ${
                        isActive
                          ? 'bg-teal-50 dark:bg-teal-950/60 text-teal-800 dark:text-teal-300 font-semibold'
                          : 'text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800/70 hover:text-slate-900 dark:hover:text-slate-50'
                      }`
                    }
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span className="truncate">{item.label}</span>
                  </NavLink>
                );
              })}
            </div>
          );
        })}
      </nav>

      <div className="shrink-0 p-3 border-t border-slate-200 dark:border-slate-800 space-y-2">
        <Link
          to="/profile"
          onClick={() => setMobileOpen(false)}
          className="block px-3 py-2 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800/70 transition-colors"
        >
          <p className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">{user?.full_name}</p>
          <p className="text-xs text-slate-500 dark:text-slate-400 truncate">{user?.email}</p>
        </Link>
        <Button variant="ghost" size="sm" className="w-full justify-start text-slate-600 dark:text-slate-300" onClick={handleLogout}>
          <LogOut className="w-4 h-4" />
          خروج از حساب
        </Button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      <TopFetchProgressBar />
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block w-64 shrink-0 sticky top-0 h-screen no-print">{sidebarContent}</aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex no-print">
          <div className="w-64 h-full">{sidebarContent}</div>
          <div className="flex-1 bg-slate-900/40 dark:bg-black/70" onClick={() => setMobileOpen(false)} />
        </div>
      )}

      {/* Main Content */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="h-16 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 px-4 sm:px-8 flex items-center justify-between gap-4 sm:gap-8 no-print">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="lg:hidden p-2 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              aria-label="باز کردن منو"
            >
              <Menu className="w-5 h-5" />
            </button>
            <nav className="flex items-center gap-2 text-sm text-slate-500 dark:text-slate-400 min-w-0">
              <Link to="/" className="hover:text-slate-900 dark:hover:text-slate-100 whitespace-nowrap shrink-0">
                پیشخوان
              </Link>
              <span aria-hidden="true">/</span>
              <span className="font-semibold text-slate-900 dark:text-slate-50 truncate">{currentTitle}</span>
            </nav>
          </div>

          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            <NotificationHeaderControls />
            <ThemeToggleButton compact />
            <a
              href="/api/docs"
              target="_blank"
              rel="noreferrer"
              className="hidden sm:inline-block text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-teal-700 dark:hover:text-teal-400 whitespace-nowrap shrink-0"
            >
              مستندات OpenAPI
            </a>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-8 max-w-[1360px] w-full mx-auto">{children}</main>
      </div>
    </div>
  );
}
