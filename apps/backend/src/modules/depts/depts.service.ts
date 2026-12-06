import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';

import { UserEntity } from '../users/user.entity';
import { DeptEntity } from './dept.entity';

@Injectable()
export class DeptsService {
  constructor(
    @InjectRepository(DeptEntity)
    private readonly repo: Repository<DeptEntity>,
    @InjectRepository(UserEntity)
    private readonly userRepo: Repository<UserEntity>,
  ) {}

  async tree() {
    const rows = await this.repo.find({ order: { sort: 'ASC' } });
    const nodes = new Map<string, any>();
    for (const row of rows) {
      nodes.set(row.id, { ...row, children: [] });
    }
    const roots: any[] = [];
    for (const node of nodes.values()) {
      const parent = node.pid ? nodes.get(node.pid) : undefined;
      if (parent && parent.id !== node.id) {
        parent.children.push(node);
      } else {
        roots.push(node);
      }
    }
    const clean = (list: any[]) => {
      for (const item of list) {
        if (item.children?.length) {
          clean(item.children);
        } else {
          delete item.children;
        }
      }
    };
    clean(roots);
    return roots;
  }

  async create(body: Record<string, any>) {
    const name = String(body?.name ?? '').trim();
    if (!name) throw new BadRequestException('部门名称不能为空');
    const entity = this.repo.create({
      name,
      pid: body?.pid ?? null,
      status: Number(body?.status ?? 1),
      remark: body?.remark ?? null,
      sort: Number(body?.sort ?? 0),
    });
    return this.repo.save(entity);
  }

  async update(id: string, body: Record<string, any>) {
    const dept = await this.repo.findOne({ where: { id } });
    if (!dept) throw new NotFoundException('部门不存在');
    if (body?.name !== undefined) dept.name = String(body.name).trim();
    if (body?.pid !== undefined) {
      if (body.pid === id) throw new BadRequestException('上级部门不能是自己');
      dept.pid = body.pid || null;
    }
    if (body?.status !== undefined) dept.status = Number(body.status);
    if (body?.remark !== undefined) dept.remark = body.remark || null;
    if (body?.sort !== undefined) dept.sort = Number(body.sort);
    return this.repo.save(dept);
  }

  async remove(id: string) {
    const dept = await this.repo.findOne({ where: { id } });
    if (!dept) throw new NotFoundException('部门不存在');
    const children = await this.repo.count({ where: { pid: id } });
    if (children > 0) {
      throw new BadRequestException('该部门下存在子部门，无法删除');
    }
    const users = await this.userRepo.count({ where: { deptId: id } });
    if (users > 0) {
      throw new BadRequestException('该部门下存在用户，无法删除');
    }
    await this.repo.remove(dept);
    return null;
  }
}
