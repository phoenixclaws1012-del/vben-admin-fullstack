import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';

import { GlobalList, Permissions } from '../../common/decorators';
import { DataScopeGuard } from '../data-scope/data-scope.guard';
import { AgentAuditService } from './audit.service';
import { AuditListQueryDto } from './dto/audit-list-query.dto';

/**
 * Agent 变更记录接口。
 *
 * 只读审计列表：配置与运维类操作的 before/after 留痕；普通用户不可见，
 * 入口与按钮权限由 `Agent:Audit:List` 控制。
 */
@ApiBearerAuth()
@ApiTags('Agent-审计')
@Controller('agent')
@UseGuards(DataScopeGuard)
export class AgentAuditController {
  constructor(private readonly audit: AgentAuditService) {}

  /** 变更记录列表，按操作时间倒序 */
  @ApiOperation({ summary: 'Agent 变更记录列表' })
  @Get('audit/list')
  @GlobalList()
  @Permissions('Agent:Audit:List')
  async list(@Query() query: AuditListQueryDto) {
    return this.audit.list(query);
  }
}
