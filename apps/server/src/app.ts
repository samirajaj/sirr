import 'reflect-metadata';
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

export async function createApplication(origins: string[] = ['http://localhost:3000', 'http://127.0.0.1:3000']) {
  const app = await NestFactory.create(AppModule, { logger: ['error', 'warn', 'log'] });
  app.setGlobalPrefix('api/v1');
  app.getHttpAdapter().getInstance().disable('x-powered-by');
  app.enableCors({ origin: origins, credentials: false, methods: ['GET', 'HEAD'] });
  app.enableShutdownHooks();
  return app;
}
