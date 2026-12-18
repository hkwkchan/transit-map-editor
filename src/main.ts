import { NestFactory } from '@nestjs/core';
import { join } from 'node:path';
import express from 'express';
import { AppModule } from './app.module.js';

const bootstrap = async () => {
  const app = await NestFactory.create(AppModule);
  app.getHttpAdapter().getInstance().use(
    express.static(join(process.cwd(), 'public')),
  );
  await app.listen(process.env.PORT ?? 3000);
};
await bootstrap();
