import 'dotenv/config';
import path from 'node:path';
import express from 'express';
import { createServer as createViteServer } from 'vite';
import { createApp } from './server/app.ts';
import { SystemClock } from './server/internal/platform/clock.ts';
import { loadConfig, redactConfigForLog } from './server/internal/platform/config.ts';
import { AppDatabase, runMigrationsUp } from './server/internal/platform/db.ts';
import { Logger } from './server/internal/platform/logger.ts';
import { seedDevelopmentCatalog } from './server/seed.ts';

async function bootstrap() {
  const config = loadConfig();
  const clock = new SystemClock();
  const logger = new Logger({ silent: false });

  logger.info('startup_config', redactConfigForLog(config));

  const db = new AppDatabase(config.sqliteDbPath, {
    logSqlTiming: config.logSqlTiming,
    logger,
  });

  const applied = runMigrationsUp(db);
  if (applied.length > 0) {
    logger.info('migrations_applied', { files: applied });
  }

  if (config.nodeEnv !== 'production') {
    const seeded = seedDevelopmentCatalog(db, config, clock);
    if (seeded) logger.info('dev_catalog_seeded');
  }

  const { app, stopJobs } = createApp({ config, db, clock, logger, startBackgroundJobs: true });

  if (config.nodeEnv !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(
      express.static(distDir, {
        setHeaders: (res, filePath) => {
          if (filePath.includes(`${path.sep}tinyasr${path.sep}`)) {
            res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
            if (filePath.endsWith('.wasm')) {
              res.setHeader('Content-Type', 'application/wasm');
            }
          }
        },
      }),
    );
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const server = app.listen(config.port, '0.0.0.0', () => {
    logger.info('server_listening', { port: config.port, env: config.nodeEnv });
  });

  const shutdown = () => {
    stopJobs();
    server.close(() => {
      db.close();
      process.exit(0);
    });
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

bootstrap().catch((err) => {
  console.error('Fatal startup error:', err);
  process.exit(1);
});
