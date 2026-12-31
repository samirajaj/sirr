import 'reflect-metadata';
import type { IncomingMessage, RequestListener, ServerResponse } from 'node:http';
import { Controller, Get, Header, Inject, Module, ServiceUnavailableException } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { createHealthResponse, type HealthResponse, type ReadinessResponse } from '@sirr/contracts';
import { DatabaseReadiness } from './database.js';
import { AccountStore } from './account-store.js';

@Controller('health')
class HealthController {
  @Get()
  health(): HealthResponse { return createHealthResponse(); }
}

@Controller('ready')
class ReadinessController {
  constructor(@Inject(DatabaseReadiness) private readonly database: DatabaseReadiness) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  @Header('X-Robots-Tag', 'noindex')
  async ready(): Promise<ReadinessResponse> {
    const body: ReadinessResponse = { service: 'sirr-api', database: await this.database.check() };
    if (body.database !== 'ready') throw new ServiceUnavailableException(body);
    return body;
  }
}

@Controller('accounts')
class AccountsController {
  constructor(@Inject(AccountStore) private readonly store: AccountStore) {}

  @Get('status')
  @Header('Cache-Control', 'no-store')
  @Header('X-Robots-Tag', 'noindex')
  async status() {
    if (!await this.store.ready()) throw new ServiceUnavailableException({ storage: 'unavailable' });
    return { storage: 'ready' };
  }
}

@Module({
  controllers: [HealthController, ReadinessController, AccountsController],
  providers: [
    { provide: AccountStore, useFactory: () => new AccountStore(process.env['DATABASE_URL']) },
    { provide: DatabaseReadiness, useFactory: () => new DatabaseReadiness(process.env['DATABASE_URL']) },
  ],
})
class AppModule {}

export async function createApplication(defaultOrigins = '') {
  const origins = (process.env['CORS_ORIGINS'] ?? defaultOrigins).split(',').map(origin => origin.trim()).filter(Boolean);
  const app = await NestFactory.create(AppModule, { abortOnError: false, logger: ['error', 'warn', 'log'] });
  app.setGlobalPrefix('api/v1');
  app.getHttpAdapter().getInstance().disable('x-powered-by');
  app.enableCors({ origin: origins, credentials: false, methods: ['GET', 'HEAD'] });
  return app;
}

async function createHandler(): Promise<RequestListener> {
  const app = await createApplication();
  await app.init();
  return app.getHttpAdapter().getInstance();
}

// Vercel owns the listener. Concurrent cold requests share one Nest initialization.
let handler: Promise<RequestListener> | undefined;
export default async function handleRequest(req: IncomingMessage, res: ServerResponse) {
  handler ??= createHandler().catch(error => {
    handler = undefined;
    throw error;
  });
  const dispatch = await handler;
  dispatch(req, res);
}
