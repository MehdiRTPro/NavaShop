import type { Clock } from '../../platform/clock.ts';
import { Errors } from '../../platform/errors.ts';
import { newId } from '../../platform/idgen.ts';
import { normalizePersianText, slugifyPersian } from '../../platform/persian.ts';
import type { AuditRecorder } from '../audit/service.ts';
import type { RbacRepository } from './repository.ts';

export interface RoleInputDto {
  name: string;
  slug?: string;
  description?: string;
  permissions: string[];
}

export class RbacService {
  private readonly repo: RbacRepository;
  private readonly clock: Clock;
  private readonly audit: AuditRecorder;

  constructor(repo: RbacRepository, clock: Clock, audit: AuditRecorder) {
    this.repo = repo;
    this.clock = clock;
    this.audit = audit;
  }

  listPermissions() {
    return this.repo.listPermissions();
  }

  listRoles() {
    return this.repo.listRoles();
  }

  private assertPermissionsAllowed(
    requestedPerms: string[],
    actorPermissions: Set<string>,
    isActorOwner: boolean,
  ): string[] {
    const validCodes = new Set(this.repo.listPermissions().map((p) => p.code));
    const unique = Array.from(new Set(requestedPerms));
    for (const code of unique) {
      if (!validCodes.has(code)) {
        throw Errors.validation(`دسترسی نامعتبر است: ${code}`);
      }
      if (!isActorOwner && !actorPermissions.has(code)) {
        throw Errors.forbidden(`شما مجاز به اعطای دسترسی «${code}» نیستید زیرا خودتان آن را ندارید.`);
      }
    }
    return unique;
  }

  createRole(
    input: RoleInputDto,
    actor: { userId: string; email: string; permissions: Set<string>; roleSlugs: string[]; ip?: string; requestId?: string },
  ) {
    const name = normalizePersianText(input.name || '');
    if (name.length < 2 || name.length > 80) {
      throw Errors.validation('نام نقش باید بین ۲ تا ۸۰ کاراکتر باشد.');
    }
    const slug = slugifyPersian(input.slug || name);
    const isOwner = actor.roleSlugs.includes('owner');
    const perms = this.assertPermissionsAllowed(input.permissions ?? [], actor.permissions, isOwner);

    const role = {
      id: newId('role'),
      slug,
      name,
      description: normalizePersianText(input.description || ''),
      is_system: 0,
      created_at: this.clock.nowIso(),
    };
    this.repo.createRole(role, perms);

    this.audit.record({
      actorType: 'staff',
      actorId: actor.userId,
      actorEmail: actor.email,
      action: 'rbac.role_created',
      resourceType: 'role',
      resourceId: role.id,
      ip: actor.ip,
      requestId: actor.requestId,
      diff: { name: role.name, slug: role.slug, permissions: perms },
    });

    return this.repo.getRoleById(role.id);
  }

  updateRole(
    id: string,
    input: RoleInputDto,
    actor: { userId: string; email: string; permissions: Set<string>; roleSlugs: string[]; ip?: string; requestId?: string },
  ) {
    const existing = this.repo.getRoleById(id);
    if (!existing) throw Errors.notFound('نقش مورد نظر یافت نشد.');

    if (existing.slug === 'owner') {
      throw Errors.forbidden('نقش مالک قابل ویرایش یا تغییر دسترسی نیست.');
    }

    const name = normalizePersianText(input.name || existing.name);
    if (name.length < 2 || name.length > 80) {
      throw Errors.validation('نام نقش باید بین ۲ تا ۸۰ کاراکتر باشد.');
    }
    const isOwner = actor.roleSlugs.includes('owner');
    const perms = this.assertPermissionsAllowed(input.permissions ?? [], actor.permissions, isOwner);

    // Prevent removing permissions the actor doesn't hold when editing a role with higher privileges
    if (!isOwner) {
      for (const prevPerm of existing.permissions) {
        if (!perms.includes(prevPerm) && !actor.permissions.has(prevPerm)) {
          throw Errors.forbidden(`شما مجاز به حذف دسترسی «${prevPerm}» از این نقش نیستید.`);
        }
      }
    }

    this.repo.updateRole(id, name, normalizePersianText(input.description ?? existing.description), perms);

    this.audit.record({
      actorType: 'staff',
      actorId: actor.userId,
      actorEmail: actor.email,
      action: 'rbac.role_updated',
      resourceType: 'role',
      resourceId: id,
      ip: actor.ip,
      requestId: actor.requestId,
      diff: { before_permissions: existing.permissions, after_permissions: perms },
    });

    return this.repo.getRoleById(id);
  }

  deleteRole(
    id: string,
    actor: { userId: string; email: string; ip?: string; requestId?: string },
  ) {
    const existing = this.repo.getRoleById(id);
    if (!existing) throw Errors.notFound('نقش مورد نظر یافت نشد.');
    if (existing.is_system === 1 || existing.slug === 'owner') {
      throw Errors.forbidden('نقش‌های سیستمی و نقش مالک قابل حذف نیستند.');
    }
    const usageCount = this.repo.countUsersWithRole(id);
    if (usageCount > 0) {
      throw Errors.conflict('این نقش به کاربرانی اختصاص داده شده است. ابتدا نقش را از کاربران جدا کنید.');
    }

    this.repo.deleteRole(id);
    this.audit.record({
      actorType: 'staff',
      actorId: actor.userId,
      actorEmail: actor.email,
      action: 'rbac.role_deleted',
      resourceType: 'role',
      resourceId: id,
      ip: actor.ip,
      requestId: actor.requestId,
      diff: { slug: existing.slug, name: existing.name },
    });
  }
}
