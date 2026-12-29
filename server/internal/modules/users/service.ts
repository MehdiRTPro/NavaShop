import type { Clock } from '../../platform/clock.ts';
import { hashPassword } from '../../platform/crypto.ts';
import { Errors } from '../../platform/errors.ts';
import { newId } from '../../platform/idgen.ts';
import type { PaginationParams } from '../../platform/pagination.ts';
import { isValidPassword, normalizePersianText } from '../../platform/persian.ts';
import type { AuditRecorder } from '../audit/service.ts';
import type { RbacRepository } from '../rbac/repository.ts';
import type { UsersRepository } from './repository.ts';

export class UsersService {
  private readonly repo: UsersRepository;
  private readonly rbacRepo: RbacRepository;
  private readonly clock: Clock;
  private readonly audit: AuditRecorder;

  constructor(repo: UsersRepository, rbacRepo: RbacRepository, clock: Clock, audit: AuditRecorder) {
    this.repo = repo;
    this.rbacRepo = rbacRepo;
    this.clock = clock;
    this.audit = audit;
  }

  list(search: string | undefined, pg: PaginationParams) {
    return this.repo.list(search ? normalizePersianText(search) : undefined, pg);
  }

  getById(id: string) {
    const user = this.repo.getById(id);
    if (!user) throw Errors.notFound('کاربر مورد نظر یافت نشد.');
    return user;
  }

  private validateRoleGrantAllowed(
    roleIds: string[],
    actor: { permissions: Set<string>; roleSlugs: string[] },
  ) {
    const roles = this.rbacRepo.getRolesByIds(roleIds);
    if (roles.length !== new Set(roleIds).size) {
      throw Errors.validation('یک یا چند نقش انتخاب‌شده معتبر نیستند.');
    }
    const isActorOwner = actor.roleSlugs.includes('owner');
    for (const role of roles) {
      if (role.slug === 'owner' && !isActorOwner) {
        throw Errors.forbidden('تنها مالک می‌تواند نقش مالک را تخصیص دهد.');
      }
      if (!isActorOwner) {
        for (const perm of role.permissions) {
          if (!actor.permissions.has(perm)) {
            throw Errors.forbidden(`شما مجاز به اعطای نقشی با دسترسی «${perm}» نیستید.`);
          }
        }
      }
    }
    return roles;
  }

  create(
    input: { full_name: string; email: string; password: string; is_active?: boolean; role_ids: string[] },
    actor: { userId: string; email: string; permissions: Set<string>; roleSlugs: string[]; ip?: string; requestId?: string },
  ) {
    const fullName = normalizePersianText(input.full_name || '');
    const email = (input.email || '').trim().toLowerCase();
    const password = input.password || '';
    const roleIds = Array.from(new Set(input.role_ids || []));

    if (fullName.length < 2 || fullName.length > 100) {
      throw Errors.validation('نام کاربر باید بین ۲ تا ۱۰۰ کاراکتر باشد.');
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      throw Errors.validation('ایمیل معتبر نیست.');
    }
    const pw = isValidPassword(password);
    if (!pw.ok) throw Errors.validation(pw.message!);

    if (this.repo.getRawByEmail(email)) {
      throw Errors.conflict('کاربری با این ایمیل از قبل وجود دارد.');
    }

    this.validateRoleGrantAllowed(roleIds, actor);

    const id = newId('usr');
    const nowIso = this.clock.nowIso();
    this.repo.create({
      id,
      fullName,
      email,
      passwordHash: hashPassword(password),
      isActive: input.is_active ?? true,
      roleIds,
      nowIso,
    });

    this.audit.record({
      actorType: 'staff',
      actorId: actor.userId,
      actorEmail: actor.email,
      action: 'users.created',
      resourceType: 'user',
      resourceId: id,
      ip: actor.ip,
      requestId: actor.requestId,
      diff: { email, full_name: fullName, role_ids: roleIds },
    });

    return this.repo.getById(id)!;
  }

  update(
    id: string,
    input: { full_name?: string; is_active?: boolean },
    actor: { userId: string; email: string; ip?: string; requestId?: string },
  ) {
    const existing = this.repo.getById(id);
    if (!existing) throw Errors.notFound('کاربر مورد نظر یافت نشد.');

    const fullName = input.full_name !== undefined ? normalizePersianText(input.full_name) : existing.full_name;
    const isActive = input.is_active !== undefined ? Boolean(input.is_active) : existing.is_active;
    if (fullName.length < 2 || fullName.length > 100) {
      throw Errors.validation('نام کاربر باید بین ۲ تا ۱۰۰ کاراکتر باشد.');
    }

    this.repo.withTx(() => {
      const isOwner = existing.roles.some((r) => r.slug === 'owner');
      if (isOwner && !isActive && this.repo.countActiveOwnersExcluding(id) < 1) {
        throw Errors.conflict('آخرین مالک فعال سامانه را نمی‌توان غیرفعال کرد.');
      }
      if (id === actor.userId && !isActive) {
        throw Errors.forbidden('نمی‌توانید حساب کاربری خودتان را غیرفعال کنید.');
      }
      this.repo.update(id, fullName, isActive, this.clock.nowIso());
    });

    this.audit.record({
      actorType: 'staff',
      actorId: actor.userId,
      actorEmail: actor.email,
      action: 'users.updated',
      resourceType: 'user',
      resourceId: id,
      ip: actor.ip,
      requestId: actor.requestId,
      diff: { before: { full_name: existing.full_name, is_active: existing.is_active }, after: { full_name: fullName, is_active: isActive } },
    });

    return this.repo.getById(id)!;
  }

  assignRoles(
    id: string,
    roleIdsInput: string[],
    actor: { userId: string; email: string; permissions: Set<string>; roleSlugs: string[]; ip?: string; requestId?: string },
  ) {
    if (id === actor.userId) {
      throw Errors.forbidden('کاربران مجاز به تغییر نقش‌های خودشان نیستند.');
    }
    const existing = this.repo.getById(id);
    if (!existing) throw Errors.notFound('کاربر مورد نظر یافت نشد.');

    const roleIds = Array.from(new Set(roleIdsInput || []));
    const nextRoles = this.validateRoleGrantAllowed(roleIds, actor);

    this.repo.withTx(() => {
      const wasOwner = existing.roles.some((r) => r.slug === 'owner');
      const willBeOwner = nextRoles.some((r) => r.slug === 'owner');
      if (wasOwner && !willBeOwner && this.repo.countActiveOwnersExcluding(id) < 1) {
        throw Errors.conflict('نقش مالک را نمی‌توان از آخرین مالک فعال سامانه سلب کرد.');
      }
      this.repo.setRoles(id, roleIds, this.clock.nowIso());
    });

    this.audit.record({
      actorType: 'staff',
      actorId: actor.userId,
      actorEmail: actor.email,
      action: 'users.roles_assigned',
      resourceType: 'user',
      resourceId: id,
      ip: actor.ip,
      requestId: actor.requestId,
      diff: { before_roles: existing.roles.map((r) => r.slug), after_role_ids: roleIds },
    });

    return this.repo.getById(id)!;
  }

  delete(
    id: string,
    actor: { userId: string; email: string; ip?: string; requestId?: string },
  ) {
    if (id === actor.userId) {
      throw Errors.forbidden('نمی‌توانید حساب کاربری خودتان را حذف کنید.');
    }
    const existing = this.repo.getById(id);
    if (!existing) throw Errors.notFound('کاربر مورد نظر یافت نشد.');

    this.repo.withTx(() => {
      const isOwner = existing.roles.some((r) => r.slug === 'owner');
      if (isOwner && this.repo.countActiveOwnersExcluding(id) < 1) {
        throw Errors.conflict('آخرین مالک فعال سامانه قابل حذف نیست.');
      }
      this.repo.delete(id);
    });

    this.audit.record({
      actorType: 'staff',
      actorId: actor.userId,
      actorEmail: actor.email,
      action: 'users.deleted',
      resourceType: 'user',
      resourceId: id,
      ip: actor.ip,
      requestId: actor.requestId,
      diff: { email: existing.email },
    });
  }
}
