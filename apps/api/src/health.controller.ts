import { Controller, Get } from '@nestjs/common';
import { SCHEDULING_PACKAGE } from '@memora/scheduling';

// Tymczasowy healthcheck szkieletu; właściwy (z bazą i Redisem) powstanie w fazie 1.
@Controller('health')
export class HealthController {
  @Get()
  health(): { status: 'ok'; filterAstVersion: number } {
    return { status: 'ok', filterAstVersion: SCHEDULING_PACKAGE.filterAstVersion };
  }
}
