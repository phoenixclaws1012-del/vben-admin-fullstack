import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Post,
  Put,
} from '@nestjs/common';

import { DeptsService } from './depts.service';

@Controller('system/dept')
export class DeptsController {
  constructor(private readonly depts: DeptsService) {}

  @Get('list')
  async list() {
    return this.depts.tree();
  }

  @Post()
  async create(@Body() body: Record<string, any>) {
    return this.depts.create(body);
  }

  @Put(':id')
  async update(@Param('id') id: string, @Body() body: Record<string, any>) {
    return this.depts.update(id, body);
  }

  @Delete(':id')
  async remove(@Param('id') id: string) {
    return this.depts.remove(id);
  }
}
