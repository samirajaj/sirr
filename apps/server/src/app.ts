import 'reflect-metadata';
import { Controller, Get, Module, type INestApplication } from '@nestjs/common';
import { createHealthResponse, type HealthResponse } from '@sirr/contracts';

@Controller('health')
class HealthController {
  @Get()
  health(): HealthResponse { return createHealthResponse(); }
}

@Module({ controllers: [HealthController] })
export class AppModule {}

export function configureApplication(app: INestApplication, origins: string[]) {
  app.setGlobalPrefix('api/v1');
  app.getHttpAdapter().getInstance().disable('x-powered-by');
  app.enableCors({ origin: origins, credentials: false, methods: ['GET', 'HEAD'] });
  app.enableShutdownHooks();
}
