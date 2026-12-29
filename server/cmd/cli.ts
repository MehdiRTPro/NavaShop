import 'dotenv/config';
import path from 'node:path';
import readline from 'node:readline/promises';
import { stdin as input, stdout as output } from 'node:process';
import { SystemClock } from '../internal/platform/clock.ts';
import { loadConfig } from '../internal/platform/config.ts';
import { AppDatabase, runMigrationsDown, runMigrationsUp } from '../internal/platform/db.ts';
import { Logger } from '../internal/platform/logger.ts';
import { AuditRepository } from '../internal/modules/audit/repository.ts';
import { AuditService } from '../internal/modules/audit/service.ts';
import { AuthRepository } from '../internal/modules/auth/repository.ts';
import { AuthService } from '../internal/modules/auth/service.ts';
import { NoopEmailSender } from '../internal/modules/auth/model.ts';
import { RbacRepository } from '../internal/modules/rbac/repository.ts';
import { SetupRepository } from '../internal/modules/setup/repository.ts';
import { SetupService } from '../internal/modules/setup/service.ts';
import { seedDevelopmentCatalog, seedMockDataFromSql } from '../seed.ts';

async function main() {
  const [, , cmd, arg1] = process.argv;
  const config = loadConfig();
  const clock = new SystemClock();
  const logger = new Logger();
  const db = new AppDatabase(config.sqliteDbPath, { logger });

  try {
    switch (cmd) {
      case 'migrate:up': {
        const applied = runMigrationsUp(db);
        console.log('Migrations applied:', applied.length ? applied : 'up to date');
        break;
      }
      case 'migrate:down': {
        const reverted = runMigrationsDown(db);
        console.log('Migration reverted:', reverted || 'none');
        break;
      }
      case 'seed': {
        runMigrationsUp(db);
        const seededCatalog = seedDevelopmentCatalog(db, config, clock);
        const seededMockSql = seedMockDataFromSql(db, config);
        console.log(
          seededCatalog || seededMockSql
            ? 'Mock SQL dataset applied cleanly across all modules.'
            : 'No seed files applied.',
        );
        break;
      }
      case 'db:backup': {
        const dest = arg1 || path.join(config.backupDir, `backup-${Date.now()}.db`);
        db.backupTo(dest);
        console.log('SQLite online backup written to:', dest);
        break;
      }
      case 'setup:owner': {
        runMigrationsUp(db);
        const rl = readline.createInterface({ input, output });
        const storeName = await rl.question('Store name: ');
        const fullName = await rl.question('Owner full name: ');
        const email = await rl.question('Owner email: ');
        const password = await rl.question('Password (min 8 chars, letters+digits): ');
        const currency = (await rl.question('Currency display (toman/rial) [toman]: ')) || 'toman';
        rl.close();

        const audit = new AuditService(new AuditRepository(db), clock);
        const setup = new SetupService(new SetupRepository(db), clock, audit);
        const res = setup.install(
          {
            store_name: storeName,
            full_name: fullName,
            email,
            password,
            password_confirmation: password,
            currency_display: currency === 'rial' ? 'rial' : 'toman',
          },
          { actorType: 'cli' },
        );
        console.log('Owner created and setup locked:', res.owner);
        break;
      }
      case 'user:reset-password': {
        if (!arg1) {
          console.error('Usage: npm run cli user:reset-password <email>');
          process.exit(1);
        }
        runMigrationsUp(db);
        const rl = readline.createInterface({ input, output });
        const newPassword = await rl.question(`New password for ${arg1}: `);
        rl.close();

        const audit = new AuditService(new AuditRepository(db), clock);
        const auth = new AuthService(
          new AuthRepository(db),
          new RbacRepository(db),
          config,
          clock,
          audit,
          new NoopEmailSender(),
        );
        auth.cliResetStaffPassword(arg1, newPassword);
        console.log('Password reset successfully for:', arg1);
        break;
      }
      default:
        console.log('Available commands: migrate:up, migrate:down, seed, setup:owner, user:reset-password <email>, db:backup [dest]');
        process.exit(1);
    }
  } finally {
    db.close();
  }
}

main().catch((err) => {
  console.error('CLI error:', err instanceof Error ? err.message : err);
  process.exit(1);
});
