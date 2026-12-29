import type { Clock } from '../../platform/clock.ts';
import { hashPassword } from '../../platform/crypto.ts';
import { Errors } from '../../platform/errors.ts';
import { newId } from '../../platform/idgen.ts';
import { isValidPassword, normalizePersianText } from '../../platform/persian.ts';
import type { AuditRecorder } from '../audit/service.ts';
import type { SetupRepository } from './repository.ts';

export interface SetupInstallDto {
  store_name: string;
  full_name: string;
  email: string;
  password: string;
  password_confirmation: string;
  currency_display: 'toman' | 'rial';
}

export class SetupService {
  private readonly repo: SetupRepository;
  private readonly clock: Clock;
  private readonly audit: AuditRecorder;

  constructor(repo: SetupRepository, clock: Clock, audit: AuditRecorder) {
    this.repo = repo;
    this.clock = clock;
    this.audit = audit;
  }

  getStatus(): { installed: boolean } {
    return { installed: this.repo.isInstalled() };
  }

  install(input: SetupInstallDto, meta: { ip?: string; requestId?: string; actorType?: 'system' | 'cli' } = {}) {
    if (this.repo.isInstalled()) {
      throw Errors.setupCompleted();
    }

    const storeName = normalizePersianText(input.store_name || '');
    const fullName = normalizePersianText(input.full_name || '');
    const email = (input.email || '').trim().toLowerCase();
    const password = input.password || '';
    const confirm = input.password_confirmation || '';
    const currency = input.currency_display;

    if (storeName.length < 2 || storeName.length > 100) {
      throw Errors.validation('نام فروشگاه باید بین ۲ تا ۱۰۰ کاراکتر باشد.');
    }
    if (fullName.length < 2 || fullName.length > 100) {
      throw Errors.validation('نام و نام خانوادگی مالک باید بین ۲ تا ۱۰۰ کاراکتر باشد.');
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      throw Errors.validation('نشانی ایمیل معتبر نیست.');
    }
    if (password !== confirm) {
      throw Errors.validation('رمز عبور و تکرار آن یکسان نیستند.');
    }
    const pwCheck = isValidPassword(password);
    if (!pwCheck.ok) {
      throw Errors.validation(pwCheck.message!);
    }
    if (currency !== 'toman' && currency !== 'rial') {
      throw Errors.validation('واحد نمایش قیمت باید تومان یا ریال باشد.');
    }

    const passwordHash = hashPassword(password);
    const ownerUserId = newId('usr');
    const nowIso = this.clock.nowIso();

    this.repo.withTx(() => {
      // Re-check inside BEGIN IMMEDIATE transaction so concurrent requests cannot create two owners.
      if (this.repo.isInstalled() || this.repo.countOwners() > 0) {
        throw Errors.setupCompleted();
      }
      this.repo.insertOwnerUser({
        userId: ownerUserId,
        fullName,
        email,
        passwordHash,
        nowIso,
      });
      this.repo.upsertSetting('store_name', storeName, nowIso);
      this.repo.upsertSetting('seo_title', storeName, nowIso);
      this.repo.upsertSetting('currency_display', currency, nowIso);
      this.repo.markInstalled(ownerUserId, nowIso);

      this.audit.record({
        actorType: meta.actorType ?? 'system',
        actorId: ownerUserId,
        actorEmail: email,
        action: 'setup.completed',
        resourceType: 'setup',
        resourceId: '1',
        ip: meta.ip,
        requestId: meta.requestId,
        diff: { store_name: storeName, currency_display: currency },
      });
    });

    return {
      installed: true,
      owner: {
        id: ownerUserId,
        full_name: fullName,
        email,
      },
    };
  }
}
