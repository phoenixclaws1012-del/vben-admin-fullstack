import type { UIMessageChunk } from 'ai';
import type { Response } from 'express';

import type { AuthUser } from '../../../common/current-user.decorator';

import {
  Body,
  Controller,
  Get,
  Param,
  Post,
  Query,
  Res,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import {
  ApiBearerAuth,
  ApiConsumes,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { pipeUIMessageStreamToResponse } from 'ai';
import { memoryStorage } from 'multer';

import { CurrentUser } from '../../../common/current-user.decorator';
import { Permissions, ScopedList, SkipWrap } from '../../../common/decorators';
import { DataScopeGuard } from '../../data-scope/data-scope.guard';
import { AgentDefinitionService } from '../definition/agent-definition.service';
import { AgentSessionService } from '../session/agent-session.service';
import { AgentAttachmentService } from './agent-attachment.service';
import { AgentChatService } from './chat.service';
import {
  AgentChatDto,
  AgentSessionListQueryDto,
  AgentStopDto,
} from './dto/agent-chat.dto';

/**
 * 对话接口。
 *
 * `chat` 与 `resume` 直接写 SSE，不套统一响应包装；
 * `stop` 是独立接口，调用后由 runtime 中止模型调用，而不是靠断连接。
 */
@ApiBearerAuth()
@ApiTags('Agent-对话')
@Controller('agent')
@UseGuards(DataScopeGuard)
export class AgentChatController {
  constructor(
    private readonly chat: AgentChatService,
    private readonly definitions: AgentDefinitionService,
    private readonly sessions: AgentSessionService,
    private readonly attachments: AgentAttachmentService,
  ) {}

  /** artifact 全量数据 */
  @ApiOperation({ summary: '读取 artifact' })
  @Get('artifact/:id')
  @Permissions('Agent:Workspace:Use')
  async artifact(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.chat.artifact(user, id);
  }

  /** 我的会话列表 */
  @ApiOperation({ summary: '会话列表' })
  @Get('session/list')
  @Permissions('Agent:Workspace:Use')
  @ScopedList()
  async listSessions(
    @CurrentUser() user: AuthUser,
    @Query() query: AgentSessionListQueryDto,
  ) {
    const page = query.page ?? 1;
    const pageSize = query.pageSize ?? 20;
    const { items, total } = await this.sessions.list(
      user.id,
      page,
      pageSize,
      query.keyword,
    );
    const names = new Map<string, string>();
    for (const definition of await this.definitions.listAll()) {
      if (!names.has(definition.key)) {
        names.set(definition.key, definition.name);
      }
    }
    return {
      items: items.map((item) => ({
        agentKey: item.agentKey,
        agentName: names.get(item.agentKey) ?? item.agentKey,
        agentVersion: item.agentVersion,
        createTime: item.createdAt.toISOString(),
        id: item.id,
        lastActiveAt: item.lastActiveAt.toISOString(),
        title: item.title,
      })),
      total,
    };
  }

  /** 会话消息，刷新后回放 */
  @ApiOperation({ summary: '会话消息' })
  @Get('session/:id/messages')
  @Permissions('Agent:Workspace:Use')
  async messages(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.chat.messages(user, id);
  }

  /** 续流：回放已产出 chunk 后接实时 */
  @ApiOperation({ summary: '续流（SSE）' })
  @Get('chat/:sessionId/stream')
  @Permissions('Agent:Workspace:Use')
  @SkipWrap()
  async resume(
    @CurrentUser() user: AuthUser,
    @Param('sessionId') sessionId: string,
    @Query('runId') runId: string,
    @Res() response: Response,
  ): Promise<void> {
    const stream = await this.chat.resume(user, sessionId, runId);
    response.setHeader('x-agent-run-id', runId);
    await pipeUIMessageStreamToResponse({
      response,
      stream: stream as ReadableStream<UIMessageChunk>,
    });
  }

  /** 停止当前 run */
  @ApiOperation({ summary: '停止生成' })
  @Permissions('Agent:Workspace:Use')
  @Post('chat/:sessionId/stop')
  async stop(
    @CurrentUser() user: AuthUser,
    @Param('sessionId') sessionId: string,
    @Body() body: AgentStopDto,
  ) {
    return this.chat.stop(user, sessionId, body.runId);
  }

  /** 发起对话，返回 UIMessageStream */
  @ApiOperation({ summary: 'Agent 对话（SSE）' })
  @Permissions('Agent:Workspace:Use')
  @Post('chat')
  @SkipWrap()
  async stream(
    @CurrentUser() user: AuthUser,
    @Body() dto: AgentChatDto,
    @Res() response: Response,
  ): Promise<void> {
    const abort = new AbortController();
    response.on('close', () => {
      if (!response.writableEnded) abort.abort();
    });
    const result = await this.chat.stream(user, dto, abort.signal);
    response.setHeader('x-agent-key', result.agentKey);
    response.setHeader('x-agent-name', encodeURIComponent(result.agentName));
    response.setHeader('x-agent-run-id', result.runId);
    response.setHeader('x-agent-session-id', result.sessionId);
    await pipeUIMessageStreamToResponse({
      response,
      stream: result.stream as ReadableStream<UIMessageChunk>,
    });
  }

  /** 工作台附件上传：复用文件存储与解析，权限只要求工作台使用 */
  @ApiConsumes('multipart/form-data')
  @ApiOperation({ summary: '工作台附件上传' })
  @Permissions('Agent:Workspace:Use')
  @Post('attachment/upload')
  @UseInterceptors(
    FileInterceptor('file', {
      limits: { fileSize: 25 * 1024 * 1024 },
      storage: memoryStorage(),
    }),
  )
  async uploadAttachment(
    @UploadedFile() file: Express.Multer.File,
    @CurrentUser() user: AuthUser,
  ) {
    return this.attachments.upload(file, user);
  }
}
