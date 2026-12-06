import { Controller, Get } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  HealthCheck,
  HealthCheckService,
  TypeOrmHealthIndicator,
} from '@nestjs/terminus';

import { Public } from '../../common/decorators';

/**
 * 健康检查接口，用于探针与部署校验。
 */
@ApiTags('健康检查')
@Controller('health')
export class HealthController {
  constructor(
    private readonly health: HealthCheckService,
    private readonly db: TypeOrmHealthIndicator,
  ) {}

  /** 检查数据库连接状态 */
  @ApiOperation({ summary: '健康检查' })
  @Get()
  @HealthCheck()
  @Public()
  check() {
    return this.health.check([() => this.db.pingCheck('database')]);
  }
}
