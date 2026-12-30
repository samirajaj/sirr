import 'reflect-metadata';
import type { IncomingMessage, RequestListener, ServerResponse } from 'node:http';
import { Controller, Get, Module } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { createHealthResponse, type HealthResponse } from '@sirr/contracts';

@Controller('health')
class HealthController {
  @Get()
  health(): HealthResponse { return createHealthResponse(); }
}

@Module({ controllers: [HealthController] })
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
