import 'reflect-metadata';
import type { IncomingMessage, RequestListener, ServerResponse } from 'node:http';
import { Controller, Get, Header, Inject, Module, ServiceUnavailableException } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { accountOrigin, createHealthResponse, type HealthResponse, type ReadinessResponse } from '@sirr/contracts';
import { DatabaseReadiness } from './database.js';
import { AccountStore } from './account-store.js';
import { AccountsController } from './accounts/controller.js';

@Controller('health')
class HealthController {
  @Get()
  health(): HealthResponse { return createHealthResponse(!!accountOrigin(process.env) && !!process.env.DATABASE_URL); }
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
  const app = await NestFactory.create<NestExpressApplication>(AppModule, { abortOnError: false, logger: ['error', 'warn', 'log'] });
  // Keep the larger limit off the ordinary JSON parser. Only signed-in uploads use this media type.
  app.useBodyParser('raw', { type: 'application/vnd.sirr.voice+json', limit: 700_000, inflate: false });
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
