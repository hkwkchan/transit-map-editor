import { Module } from '@nestjs/common';
import { AppController } from './app.controller.js';
import { AppService } from './app.service.js';
import { MapsController } from './maps.controller.js';

@Module({
  imports: [],
  controllers: [AppController, MapsController],
  providers: [AppService],
})
export class AppModule {}
