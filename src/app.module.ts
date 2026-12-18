import { Module } from '@nestjs/common';
import { AppController } from './app.controller.js';
import { MapsController } from './maps.controller.js';

@Module({
  imports: [],
  controllers: [AppController, MapsController],
})
export class AppModule {}
