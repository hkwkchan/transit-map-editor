import { Controller, Get, Redirect } from '@nestjs/common';

@Controller()
export class AppController {
  @Get()
  @Redirect('/maps', 302)
  redirectToMaps(): void {}
}
