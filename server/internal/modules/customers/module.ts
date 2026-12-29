import type { AppDatabase } from '../../platform/db.ts';
import type { Clock } from '../../platform/clock.ts';
import { Errors } from '../../platform/errors.ts';
import { newId } from '../../platform/idgen.ts';
import { buildPaginatedResponse, parsePagination, type PaginationParams } from '../../platform/pagination.ts';
import { normalizePersianText } from '../../platform/persian.ts';
import type { AuditRecorder } from '../audit/service.ts';
import { Router, type Request, type RequestHandler, type Response } from 'express';
import { asyncHandler } from '../../platform/middleware.ts';

export interface CustomerAddressRow {
  id: string;
  customer_id: string;
  label: string;
  recipient_name: string;
  province: string;
  city: string;
  address_line: string;
  postal_code: string;
  phone: string;
  is_default: number;
  created_at: string;
}

export class CustomersRepository {
  private readonly db: AppDatabase;
  constructor(db: AppDatabase) {
    this.db = db;
  }

  listAdmin(search: string | undefined, pg: PaginationParams) {
    const where = search ? '(c.full_name LIKE ? OR c.email LIKE ? OR c.phone LIKE ?)' : '1=1';
    const params = search ? [`%${search}%`, `%${search}%`, `%${search}%`] : [];
    const total = this.db.get<{ cnt: number }>(`SELECT COUNT(*) AS cnt FROM customers c WHERE ${where}`, ...params)?.cnt ?? 0;
    const rows = this.db.all<{
      id: string;
      full_name: string;
      email: string;
      phone: string;
      is_active: number;
      notes: string;
      created_at: string;
      orders_count: number;
      total_spent_rial: number;
    }>(
      `SELECT c.id, c.full_name, c.email, c.phone, c.is_active, c.notes, c.created_at,
              COUNT(o.id) AS orders_count,
              COALESCE(SUM(CASE WHEN o.status IN ('processing','completed') THEN o.total_rial ELSE 0 END), 0) AS total_spent_rial
       FROM customers c
       LEFT JOIN orders o ON o.customer_id = c.id
       WHERE ${where}
       GROUP BY c.id
       ORDER BY c.${pg.sortBy} ${pg.sortDir}
       LIMIT ? OFFSET ?`,
      ...params, pg.limit, pg.offset,
    );
    return { rows, total };
  }

  getById(id: string) {
    return this.db.get<{
      id: string;
      full_name: string;
      email: string;
      phone: string;
      is_active: number;
      notes: string;
      created_at: string;
      updated_at: string;
    }>('SELECT id, full_name, email, phone, is_active, notes, created_at, updated_at FROM customers WHERE id = ?', id) ?? null;
  }

  updateAdmin(id: string, input: { full_name: string; phone: string; is_active: number; notes: string; nowIso: string }) {
    this.db.run(
      'UPDATE customers SET full_name = ?, phone = ?, is_active = ?, notes = ?, updated_at = ? WHERE id = ?',
      input.full_name, input.phone, input.is_active, input.notes, input.nowIso, id,
    );
  }

  listAddresses(customerId: string): CustomerAddressRow[] {
    return this.db.all<CustomerAddressRow>(
      'SELECT * FROM customer_addresses WHERE customer_id = ? ORDER BY is_default DESC, created_at DESC',
      customerId,
    );
  }

  getAddress(id: string): CustomerAddressRow | null {
    return this.db.get<CustomerAddressRow>('SELECT * FROM customer_addresses WHERE id = ?', id) ?? null;
  }

  createAddress(row: CustomerAddressRow): void {
    this.db.withTx(() => {
      if (row.is_default === 1) {
        this.db.run('UPDATE customer_addresses SET is_default = 0 WHERE customer_id = ?', row.customer_id);
      }
      this.db.run(
        `INSERT INTO customer_addresses (id, customer_id, label, recipient_name, province, city, address_line, postal_code, phone, is_default, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        row.id, row.customer_id, row.label, row.recipient_name, row.province, row.city,
        row.address_line, row.postal_code, row.phone, row.is_default, row.created_at,
      );
    });
  }

  deleteAddress(id: string): void {
    this.db.run('DELETE FROM customer_addresses WHERE id = ?', id);
  }

  listCustomerOrdersSummary(customerId: string) {
    return this.db.all<{
      id: string;
      order_number: string;
      status: string;
      total_rial: number;
      created_at: string;
    }>('SELECT id, order_number, status, total_rial, created_at FROM orders WHERE customer_id = ? ORDER BY created_at DESC', customerId);
  }
}

export class CustomersService {
  private readonly repo: CustomersRepository;
  private readonly clock: Clock;
  private readonly audit: AuditRecorder;

  constructor(repo: CustomersRepository, clock: Clock, audit: AuditRecorder) {
    this.repo = repo;
    this.clock = clock;
    this.audit = audit;
  }

  listAdmin(search: string | undefined, pg: PaginationParams) {
    return this.repo.listAdmin(search ? normalizePersianText(search) : undefined, pg);
  }

  getAdminDetail(id: string) {
    const cust = this.repo.getById(id);
    if (!cust) throw Errors.notFound('مشتری یافت نشد.');
    return {
      ...cust,
      is_active: cust.is_active === 1,
      addresses: this.repo.listAddresses(id),
      orders: this.repo.listCustomerOrdersSummary(id),
    };
  }

  updateAdmin(
    id: string,
    input: { full_name?: string; phone?: string; is_active?: boolean; notes?: string },
    actor: { userId: string; email: string; ip?: string; requestId?: string },
  ) {
    const existing = this.repo.getById(id);
    if (!existing) throw Errors.notFound('مشتری یافت نشد.');
    const full_name = input.full_name !== undefined ? normalizePersianText(input.full_name) : existing.full_name;
    const phone = input.phone !== undefined ? normalizePersianText(input.phone) : existing.phone;
    const is_active = input.is_active !== undefined ? (input.is_active ? 1 : 0) : existing.is_active;
    const notes = input.notes !== undefined ? normalizePersianText(input.notes) : existing.notes;
    this.repo.updateAdmin(id, { full_name, phone, is_active, notes, nowIso: this.clock.nowIso() });
    this.audit.record({
      actorType: 'staff',
      actorId: actor.userId,
      actorEmail: actor.email,
      action: 'customers.updated',
      resourceType: 'customer',
      resourceId: id,
      ip: actor.ip,
      requestId: actor.requestId,
      diff: { is_active },
    });
    return this.getAdminDetail(id);
  }

  listOwnAddresses(customerId: string) {
    return this.repo.listAddresses(customerId);
  }

  createOwnAddress(customerId: string, input: Record<string, unknown>) {
    const recipientName = normalizePersianText(String(input.recipient_name || ''));
    const province = normalizePersianText(String(input.province || ''));
    const city = normalizePersianText(String(input.city || ''));
    const addressLine = normalizePersianText(String(input.address_line || ''));
    const postalCode = normalizePersianText(String(input.postal_code || '')).replace(/[\s-]/g, '');
    const phone = normalizePersianText(String(input.phone || ''));

    if (!recipientName || !province || !city || addressLine.length < 5) {
      throw Errors.validation('گیرنده، استان، شهر و نشانی کامل الزامی هستند.');
    }
    if (!/^\d{10}$/.test(postalCode)) {
      throw Errors.validation('کد پستی باید دقیقاً ۱۰ رقم باشد.');
    }
    if (!/^09\d{9}$/.test(phone) && phone.length < 8) {
      throw Errors.validation('شماره تماس معتبر وارد کنید.');
    }

    const row: CustomerAddressRow = {
      id: newId('addr'),
      customer_id: customerId,
      label: normalizePersianText(String(input.label || 'منزل')),
      recipient_name: recipientName,
      province,
      city,
      address_line: addressLine,
      postal_code: postalCode,
      phone,
      is_default: input.is_default ? 1 : 0,
      created_at: this.clock.nowIso(),
    };
    this.repo.createAddress(row);
    return row;
  }

  deleteOwnAddress(customerId: string, addressId: string) {
    const addr = this.repo.getAddress(addressId);
    if (!addr) throw Errors.notFound('نشانی یافت نشد.');
    if (addr.customer_id !== customerId) throw Errors.forbidden('دسترسی به این نشانی مجاز نیست.');
    this.repo.deleteAddress(addressId);
  }
}

export class CustomersHandler {
  private readonly service: CustomersService;
  constructor(service: CustomersService) {
    this.service = service;
  }

  listAdmin = (req: Request, res: Response): void => {
    const pg = parsePagination(req, { created_at: 'created_at', full_name: 'full_name' }, 'created_at');
    const search = typeof req.query.q === 'string' ? req.query.q : undefined;
    const { rows, total } = this.service.listAdmin(search, pg);
    res.json(buildPaginatedResponse(rows, total, pg.page, pg.limit, '/api/v1/admin/customers'));
  };

  getAdmin = (req: Request, res: Response): void => {
    res.json({ data: this.service.getAdminDetail(String(req.params.id)) });
  };

  updateAdmin = (req: Request, res: Response): void => {
    const actor = req.staffAuth!;
    res.json({
      data: this.service.updateAdmin(String(req.params.id), req.body ?? {}, {
        userId: actor.userId,
        email: actor.email,
        ip: req.ip,
        requestId: req.requestId,
      }),
    });
  };

  listOwnAddresses = (req: Request, res: Response): void => {
    res.json({ data: this.service.listOwnAddresses(req.customerAuth!.customerId) });
  };

  createOwnAddress = (req: Request, res: Response): void => {
    res.status(201).json({ data: this.service.createOwnAddress(req.customerAuth!.customerId, req.body ?? {}) });
  };

  deleteOwnAddress = (req: Request, res: Response): void => {
    this.service.deleteOwnAddress(req.customerAuth!.customerId, String(req.params.id));
    res.status(204).end();
  };
}

export function createCustomersAdminRouter(handler: CustomersHandler, requirePerm: (p: string) => RequestHandler): Router {
  const router = Router();
  router.get('/', requirePerm('customers.view'), asyncHandler(handler.listAdmin));
  router.get('/:id', requirePerm('customers.view'), asyncHandler(handler.getAdmin));
  router.put('/:id', requirePerm('customers.update'), asyncHandler(handler.updateAdmin));
  return router;
}

export function createCustomerAddressPublicRouter(handler: CustomersHandler, requireCustomer: RequestHandler): Router {
  const router = Router();
  router.get('/', requireCustomer, asyncHandler(handler.listOwnAddresses));
  router.post('/', requireCustomer, asyncHandler(handler.createOwnAddress));
  router.delete('/:id', requireCustomer, asyncHandler(handler.deleteOwnAddress));
  return router;
}
