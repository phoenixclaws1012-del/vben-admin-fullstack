import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';

import { UserEntity } from '../users/user.entity';
import { DeptEntity } from './dept.entity';
import { CreateDeptDto } from './dto/create-dept.dto';
import { UpdateDeptDto } from './dto/update-dept.dto';

/**
 * 部门服务：负责部门树的查询与维护。
 */
@Injectable()
export class DeptsService {
  constructor(
    @InjectRepository(DeptEntity)
    private readonly repo: Repository<DeptEntity>,
    @InjectRepository(UserEntity)
    private readonly userRepo: Repository<UserEntity>,
  ) {}

  /**
   * 创建部门。
   *
   * @param body 部门信息
   */
  async create(body: CreateDeptDto) {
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

  /**
   * 删除部门；存在子部门或关联用户时拒绝删除。
   *
   * @param id 部门 ID
   */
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

  /** 查询部门树，按 sort 升序组装父子层级 */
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

  /**
   * 更新部门；不允许把上级设置为自己。
   *
   * @param id 部门 ID
   * @param body 待更新字段
   */
  async update(id: string, body: UpdateDeptDto) {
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
}
