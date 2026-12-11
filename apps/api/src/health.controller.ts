import { Controller, Get } from '@nestjs/common';
import { FILTER_AST_VERSION } from '@memora/filters';

// Tymczasowy healthcheck szkieletu; właściwy (z bazą i Redisem) powstanie w fazie 1.
@Controller('health')
export class HealthController {
  @Get()
  health(): { status: 'ok'; filterAstVersion: number } {
    return { status: 'ok', filterAstVersion: FILTER_AST_VERSION };
  }
}
