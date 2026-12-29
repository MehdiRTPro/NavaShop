import fs from 'node:fs';
import path from 'node:path';
import cookieParser from 'cookie-parser';
import express, { type Express } from 'express';
import swaggerUi from 'swagger-ui-express';
import YAML from 'yaml';

import type { Clock } from './internal/platform/clock.ts';
import type { AppConfig } from './internal/platform/config.ts';
import type { AppDatabase } from './internal/platform/db.ts';
import { Errors } from './internal/platform/errors.ts';
import { LiveLogHub } from './internal/platform/live-logs.ts';
import { NotificationHub, createNotificationsRouter } from './internal/platform/notifications.ts';
import type { Logger } from './internal/platform/logger.ts';
import {
  accessLogMiddleware,
  corsMiddleware,
  errorMiddleware,
  requestIdMiddleware,
  securityHeadersMiddleware,
} from './internal/platform/middleware.ts';

import { AuditHandler } from './internal/modules/audit/handler.ts';
import { AuditRepository } from './internal/modules/audit/repository.ts';
import { createAuditRouter } from './internal/modules/audit/routes.ts';
import { AuditService } from './internal/modules/audit/service.ts';

import { SetupHandler, requireInstalledMiddleware } from './internal/modules/setup/handler.ts';
import { SetupRepository } from './internal/modules/setup/repository.ts';
import { createSetupRouter } from './internal/modules/setup/routes.ts';
import { SetupService } from './internal/modules/setup/service.ts';

import { RbacHandler, requirePermission } from './internal/modules/rbac/handler.ts';
import { RbacRepository } from './internal/modules/rbac/repository.ts';
import { createRbacRouter } from './internal/modules/rbac/routes.ts';
import { RbacService } from './internal/modules/rbac/service.ts';

import { UsersHandler } from './internal/modules/users/handler.ts';
import { UsersRepository } from './internal/modules/users/repository.ts';
import { createUsersRouter } from './internal/modules/users/routes.ts';
import { UsersService } from './internal/modules/users/service.ts';

import {
  AuthHandler,
  customerAuthMiddleware,
  optionalCustomerAuthMiddleware,
  staffCsrfMiddleware,
  staffSessionMiddleware,
} from './internal/modules/auth/handler.ts';
import { NoopEmailSender } from './internal/modules/auth/model.ts';
import { AuthRepository } from './internal/modules/auth/repository.ts';
import { createCustomerAuthRouter, createStaffAuthRouter } from './internal/modules/auth/routes.ts';
import { AuthService } from './internal/modules/auth/service.ts';

import { SettingsHandler } from './internal/modules/settings/handler.ts';
import { SettingsRepository } from './internal/modules/settings/repository.ts';
import { createSettingsRouter } from './internal/modules/settings/routes.ts';
import { SettingsService } from './internal/modules/settings/service.ts';

import { MediaHandler } from './internal/modules/media/handler.ts';
import { MediaRepository } from './internal/modules/media/repository.ts';
import { createMediaAdminRouter } from './internal/modules/media/routes.ts';
import { MediaService } from './internal/modules/media/service.ts';

import { BlogHandler } from './internal/modules/blog/handler.ts';
import { BlogRepository } from './internal/modules/blog/repository.ts';
import { createBlogAdminRouter, createBlogPublicRouter } from './internal/modules/blog/routes.ts';
import { BlogService } from './internal/modules/blog/service.ts';

import { CategoriesHandler, CategoriesRepository, CategoriesService, createCategoriesAdminRouter } from './internal/modules/categories/module.ts';
import { AttributesHandler, AttributesRepository, AttributesService, createAttributesAdminRouter } from './internal/modules/attributes/module.ts';
import { InventoryHandler, InventoryRepository, InventoryService, createInventoryAdminRouter } from './internal/modules/inventory/module.ts';

import { ProductsHandler } from './internal/modules/products/handler.ts';
import { ProductsRepository } from './internal/modules/products/repository.ts';
import { createProductsAdminRouter, createProductsPublicRouter } from './internal/modules/products/routes.ts';
import { ProductsService } from './internal/modules/products/service.ts';

import { CustomersHandler, CustomersRepository, CustomersService, createCustomerAddressPublicRouter, createCustomersAdminRouter } from './internal/modules/customers/module.ts';
import { TaxHandler, TaxRepository, TaxService, createTaxAdminRouter } from './internal/modules/tax/module.ts';
import { ShippingHandler, ShippingRepository, ShippingService, createShippingAdminRouter } from './internal/modules/shipping/module.ts';
import { CouponsHandler, CouponsRepository, CouponsService, createCouponsAdminRouter } from './internal/modules/coupons/module.ts';
import { CartHandler, CartRepository, CartService, createCartPublicRouter } from './internal/modules/cart/module.ts';
import { OrdersHandler, OrdersRepository, OrdersService, createOrdersAdminRouter, createOrdersPublicRouter } from './internal/modules/orders/module.ts';
import { ReportsHandler, ReportsService, createReportsAdminRouter } from './internal/modules/reports/module.ts';
import { FunnelTracker } from './internal/modules/reports/funnel.ts';
import { asyncHandler } from './internal/platform/middleware.ts';

export interface AppInstance {
  app: Express;
  liveLogs: LiveLogHub;
  notifications: NotificationHub;
  services: {
    audit: AuditService;
    setup: SetupService;
    rbac: RbacService;
    users: UsersService;
    auth: AuthService;
    settings: SettingsService;
    media: MediaService;
    blog: BlogService;
    categories: CategoriesService;
    attributes: AttributesService;
    inventory: InventoryService;
    products: ProductsService;
    customers: CustomersService;
    tax: TaxService;
    shipping: ShippingService;
    coupons: CouponsService;
    cart: CartService;
    orders: OrdersService;
    reports: ReportsService;
  };
  stopJobs: () => void;
}

export function createApp(deps: {
  config: AppConfig;
  db: AppDatabase;
  clock: Clock;
  logger: Logger;
  startBackgroundJobs?: boolean;
}): AppInstance {
  const { config, db, clock, logger } = deps;
  const app = express();
  app.set('trust proxy', 1);

  const liveLogs = new LiveLogHub(300);
  const notifications = new NotificationHub(60);
  const unsubscribeLogger = logger.subscribe((entry) => {
    if (entry.msg === 'http_request' || entry.msg === 'request_error') return;
    liveLogs.publishSystemLog({
      ts: entry.ts,
      level: entry.level,
      source: 'system',
      event: entry.msg,
      message: `${entry.msg}`,
      request_id: typeof entry.fields.request_id === 'string' ? entry.fields.request_id : null,
      meta: entry.fields,
    });
  });

  // Platform middleware
  app.use(requestIdMiddleware());
  app.use(securityHeadersMiddleware());
  app.use(corsMiddleware(config));
  app.use(accessLogMiddleware(logger, liveLogs));
  app.use(cookieParser());
  app.use(express.json({ limit: '2mb' }));

  // Repositories & Services
  const auditRepo = new AuditRepository(db);
  const auditService = new AuditService(auditRepo, clock, liveLogs);
  const funnelTracker = new FunnelTracker(db, clock);

  const setupRepo = new SetupRepository(db);
  const setupService = new SetupService(setupRepo, clock, auditService);

  const rbacRepo = new RbacRepository(db);
  const rbacService = new RbacService(rbacRepo, clock, auditService);

  const usersRepo = new UsersRepository(db);
  const usersService = new UsersService(usersRepo, rbacRepo, clock, auditService);

  const authRepo = new AuthRepository(db);
  const authService = new AuthService(authRepo, rbacRepo, config, clock, auditService, new NoopEmailSender());

  const settingsRepo = new SettingsRepository(db);
  const settingsService = new SettingsService(settingsRepo, clock, auditService);

  const mediaRepo = new MediaRepository(db);
  const mediaService = new MediaService(mediaRepo, config, clock, auditService);

  const blogRepo = new BlogRepository(db);
  const blogService = new BlogService(blogRepo, settingsService, clock, auditService, notifications);

  const categoriesRepo = new CategoriesRepository(db);
  const categoriesService = new CategoriesService(categoriesRepo, clock);

  const attributesRepo = new AttributesRepository(db);
  const attributesService = new AttributesService(attributesRepo, clock);

  const inventoryRepo = new InventoryRepository(db);
  const inventoryService = new InventoryService(inventoryRepo, clock, auditService);

  const productsRepo = new ProductsRepository(db);
  const productsService = new ProductsService(productsRepo, clock, auditService);

  const customersRepo = new CustomersRepository(db);
  const customersService = new CustomersService(customersRepo, clock, auditService);

  const taxRepo = new TaxRepository(db);
  const taxService = new TaxService(taxRepo, clock);

  const shippingRepo = new ShippingRepository(db);
  const shippingService = new ShippingService(shippingRepo, clock);

  const couponsRepo = new CouponsRepository(db);
  const couponsService = new CouponsService(couponsRepo, clock, auditService);

  const cartRepo = new CartRepository(db);
  const cartService = new CartService(cartRepo, productsRepo, couponsService, taxService, settingsService, clock, funnelTracker);

  const ordersRepo = new OrdersRepository(db);
  const ordersService = new OrdersService({
    repo: ordersRepo,
    cart: cartService,
    customers: customersRepo,
    shipping: shippingService,
    coupons: couponsService,
    inventory: inventoryService,
    settings: settingsService,
    clock,
    audit: auditService,
    config,
    funnel: funnelTracker,
    notifications,
  });

  const reportsService = new ReportsService(db, clock);

  // Handlers
  const auditHandler = new AuditHandler(auditService, liveLogs);
  const setupHandler = new SetupHandler(setupService);
  const rbacHandler = new RbacHandler(rbacService);
  const usersHandler = new UsersHandler(usersService);
  const authHandler = new AuthHandler(authService, config);
  const settingsHandler = new SettingsHandler(settingsService);
  const mediaHandler = new MediaHandler(mediaService);
  const blogHandler = new BlogHandler(blogService);
  const categoriesHandler = new CategoriesHandler(categoriesService);
  const attributesHandler = new AttributesHandler(attributesService);
  const inventoryHandler = new InventoryHandler(inventoryService);
  const productsHandler = new ProductsHandler(productsService, funnelTracker);
  const customersHandler = new CustomersHandler(customersService);
  const taxHandler = new TaxHandler(taxService);
  const shippingHandler = new ShippingHandler(shippingService);
  const couponsHandler = new CouponsHandler(couponsService);
  const cartHandler = new CartHandler(cartService);
  const ordersHandler = new OrdersHandler(ordersService, settingsService);
  const reportsHandler = new ReportsHandler(reportsService, funnelTracker);

  // Health endpoints
  app.get('/healthz', (_req, res) => {
    res.json({ status: 'ok', time: clock.nowIso() });
  });

  app.get('/readyz', (_req, res) => {
    try {
      db.get('SELECT 1 AS ok');
      res.json({ status: 'ready', installed: setupService.getStatus().installed });
    } catch {
      res.status(503).json({ status: 'not_ready' });
    }
  });

  // OpenAPI & Swagger UI in development
  if (config.nodeEnv !== 'production') {
    const specPath = path.resolve(process.cwd(), 'openapi/openapi.yaml');
    if (fs.existsSync(specPath)) {
      const spec = YAML.parse(fs.readFileSync(specPath, 'utf8'));
      app.get('/api/openapi.json', (_req, res) => res.json(spec));
      app.use('/api/docs', swaggerUi.serve, swaggerUi.setup(spec));
    }
  }

  // Controlled media serving endpoint
  app.get('/api/v1/media/files/:id', asyncHandler(mediaHandler.serveFile));

  // First-run setup routes (always reachable, returns 410 after completion)
  app.use('/api/v1/setup', createSetupRouter(setupHandler));

  // Guard all other API routes until installed
  const requireInstalled = requireInstalledMiddleware(setupService);
  const requireStaff = staffSessionMiddleware(authService);
  const requireCsrf = staffCsrfMiddleware(config);
  const requireCustomer = customerAuthMiddleware(authService);
  const optionalCustomer = optionalCustomerAuthMiddleware(authService);

  // Admin auth (requires installed, login doesn't require existing session)
  app.use('/api/v1/admin/auth', requireInstalled, createStaffAuthRouter(authHandler, requireStaff, requireCsrf));

  // Protected Admin API (installed + session + CSRF)
  const adminRouter = express.Router();
  adminRouter.use(requireInstalled, requireStaff, requireCsrf);
  adminRouter.use('/rbac', createRbacRouter(rbacHandler, requirePermission));
  adminRouter.use('/users', createUsersRouter(usersHandler, requirePermission));
  adminRouter.use('/settings', createSettingsRouter(settingsHandler, requirePermission));
  adminRouter.use('/audit-logs', createAuditRouter(auditHandler, requirePermission));
  adminRouter.use('/notifications', createNotificationsRouter(notifications));
  adminRouter.use('/media', createMediaAdminRouter(mediaHandler, requirePermission));
  adminRouter.use('/blog', createBlogAdminRouter(blogHandler, requirePermission));
  adminRouter.use('/categories', createCategoriesAdminRouter(categoriesHandler, requirePermission));
  adminRouter.use('/attributes', createAttributesAdminRouter(attributesHandler, requirePermission));
  adminRouter.use('/inventory', createInventoryAdminRouter(inventoryHandler, requirePermission));
  adminRouter.use('/products', createProductsAdminRouter(productsHandler, requirePermission));
  adminRouter.use('/customers', createCustomersAdminRouter(customersHandler, requirePermission));
  adminRouter.use('/tax', createTaxAdminRouter(taxHandler, requirePermission));
  adminRouter.use('/shipping', createShippingAdminRouter(shippingHandler, requirePermission));
  adminRouter.use('/coupons', createCouponsAdminRouter(couponsHandler, requirePermission));
  adminRouter.use('/orders', createOrdersAdminRouter(ordersHandler, requirePermission));
  adminRouter.use('/reports', createReportsAdminRouter(reportsHandler, requirePermission));
  app.use('/api/v1/admin', adminRouter);

  // Public / Storefront API
  const storeRouter = express.Router();
  storeRouter.use(requireInstalled);
  storeRouter.get('/settings', asyncHandler(settingsHandler.getPublic));
  storeRouter.get('/categories', asyncHandler(categoriesHandler.list));
  storeRouter.get('/attributes', asyncHandler(attributesHandler.list));
  storeRouter.post('/shipping/quote', asyncHandler(shippingHandler.quotePublic));
  storeRouter.use('/products', createProductsPublicRouter(productsHandler, optionalCustomer));
  storeRouter.use('/blog', createBlogPublicRouter(blogHandler, optionalCustomer));
  storeRouter.use('/auth', createCustomerAuthRouter(authHandler, requireCustomer));
  storeRouter.use('/addresses', createCustomerAddressPublicRouter(customersHandler, requireCustomer));
  storeRouter.use('/cart', createCartPublicRouter(cartHandler, optionalCustomer, requireCustomer));
  storeRouter.post('/analytics/funnel-event', optionalCustomer, asyncHandler(reportsHandler.recordPublicFunnelEvent));
  storeRouter.post('/checkout', requireCustomer, asyncHandler(ordersHandler.checkout));
  storeRouter.use('/orders', createOrdersPublicRouter(ordersHandler, requireCustomer));

  if (config.nodeEnv !== 'production') {
    storeRouter.post('/payments/dev-mock/callback', asyncHandler(ordersHandler.devMockCallback));
  }
  app.use('/api/v1/store', storeRouter);

  // Unknown API routes -> 404 JSON
  app.use('/api', (_req, _res, next) => {
    next(Errors.notFound('مسیر API درخواستی یافت نشد.'));
  });

  // Central error mapper
  app.use(errorMiddleware(logger, liveLogs));

  // Scheduled background jobs (scheduled blog posts + expired unpaid order release)
  let timer: NodeJS.Timeout | null = null;
  if (deps.startBackgroundJobs !== false) {
    timer = setInterval(() => {
      try {
        const pubCount = blogService.publishDueScheduledPosts();
        const relCount = ordersService.releaseExpiredUnpaidOrders();
        if (pubCount > 0 || relCount > 0) {
          logger.info('background_jobs_tick', { published_posts: pubCount, released_orders: relCount });
        }
      } catch (err) {
        logger.error('background_jobs_error', { error: err instanceof Error ? err.message : String(err) });
      }
    }, 30_000);
    timer.unref();
  }

  liveLogs.publishSystemLog({
    level: 'info',
    source: 'system',
    event: 'live_monitor_initialized',
    message: 'سرویس مانیتورینگ زنده و جمع‌آوری لاگ‌های سیستمی فعال شد.',
    meta: { environment: config.nodeEnv },
  });

  return {
    app,
    liveLogs,
    notifications,
    services: {
      audit: auditService,
      setup: setupService,
      rbac: rbacService,
      users: usersService,
      auth: authService,
      settings: settingsService,
      media: mediaService,
      blog: blogService,
      categories: categoriesService,
      attributes: attributesService,
      inventory: inventoryService,
      products: productsService,
      customers: customersService,
      tax: taxService,
      shipping: shippingService,
      coupons: couponsService,
      cart: cartService,
      orders: ordersService,
      reports: reportsService,
    },
    stopJobs: () => {
      if (timer) clearInterval(timer);
      unsubscribeLogger();
    },
  };
}
