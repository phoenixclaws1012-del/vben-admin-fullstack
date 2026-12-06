import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Post,
  Put,
  Query,
} from '@nestjs/common';

import { RolesService } from './roles.service';

@Controller('system/role')
export class RolesController {
  constructor(private readonly roles: RolesService) {}

  @Get('list')
  async list(@Query() query: Record<string, any>) {
    const { items, total } = await this.roles.list(query);
    return {
      code: 0,
      data: { items, total },
      error: null,
      message: 'ok',
    };
  }

  @Post()
  async create(@Body() body: Record<string, any>) {
    return this.roles.create(body);
  }

  @Put(':id')
  async update(@Param('id') id: string, @Body() body: Record<string, any>) {
    return this.roles.update(id, body);
  }

  @Delete(':id')
  async remove(@Param('id') id: string) {
    return this.roles.remove(id);
  }
}
