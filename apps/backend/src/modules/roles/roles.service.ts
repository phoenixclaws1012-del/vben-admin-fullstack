import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';

import { firstInt, firstString } from '../../common/query.util';
import { UserEntity } from '../users/user.entity';
import { RoleEntity } from './role.entity';

@Injectable()
export class RolesService {
  constructor(
    @InjectRepository(RoleEntity)
    private readonly repo: Repository<RoleEntity>,
    @InjectRepository(UserEntity)
    private readonly userRepo: Repository<UserEntity>,
  ) {}

  async list(query: Record<string, any>) {
    const page = Math.max(1, firstInt(query.page, 1));
    const pageSize = Math.min(200, Math.max(1, firstInt(query.pageSize, 20)));
    const qb = this.repo.createQueryBuilder('role');

    const name = firstString(query.name);
    if (name) qb.andWhere('role.name ILIKE :name', { name: `%${name}%` });
    const id = firstString(query.id);
    if (id) qb.andWhere('role.id = :id', { id });
    const remark = firstString(query.remark);
    if (remark)
      qb.andWhere('role.remark ILIKE :remark', { remark: `%${remark}%` });
    const status = firstString(query.status);
    if (['0', '1'].includes(status))
      qb.andWhere('role.status = :status', { status: Number(status) });
    const startTime = firstString(query.startTime);
    if (startTime)
      qb.andWhere('role.create_time >= :startTime', { startTime });
    const endTime = firstString(query.endTime);
    if (endTime) qb.andWhere('role.create_time <= :endTime', { endTime });

    qb.orderBy('role.create_time', 'DESC');
    const [items, total] = await qb
      .skip((page - 1) * pageSize)
      .take(pageSize)
      .getManyAndCount();

    return { items, total };
  }

  async findAll() {
    return this.repo.find({ order: { createTime: 'ASC' } });
  }

  async findByCodes(codes: string[]) {
    if (!codes?.length) return [];
    const all = await this.repo.find();
    return all.filter((role) => codes.includes(role.code));
  }

  async create(body: Record<string, any>) {
    const name = String(body?.name ?? '').trim();
    if (!name) throw new BadRequestException('角色名称不能为空');
    let code = String(body?.code ?? '').trim();
    if (!code) {
      code = `role_${Date.now()}`;
    }
    if (await this.repo.findOne({ where: { code } })) {
      throw new BadRequestException('角色标识已存在');
    }
    const entity = this.repo.create({
      name,
      code,
      status: Number(body?.status ?? 1),
      remark: body?.remark ?? null,
      permissions: Array.isArray(body?.permissions)
        ? body.permissions.map(String)
        : [],
    });
    return this.repo.save(entity);
  }

  async update(id: string, body: Record<string, any>) {
    const role = await this.repo.findOne({ where: { id } });
    if (!role) throw new NotFoundException('角色不存在');

    if (body?.name !== undefined) role.name = String(body.name).trim();
    if (body?.status !== undefined) role.status = Number(body.status);
    if (body?.remark !== undefined) role.remark = body.remark || null;
    if (Array.isArray(body?.permissions)) {
      role.permissions = body.permissions.map(String);
    }
    if (role.code === 'super') {
      role.status = 1;
    }
    return this.repo.save(role);
  }

  async remove(id: string) {
    const role = await this.repo.findOne({ where: { id } });
    if (!role) throw new NotFoundException('角色不存在');
    if (role.code === 'super') {
      throw new BadRequestException('内置超级管理员角色不可删除');
    }
    const users = await this.userRepo.find();
    const used = users.some((user) => (user.roles ?? []).includes(role.code));
    if (used) {
      throw new BadRequestException('该角色下仍有用户，无法删除');
    }
    await this.repo.remove(role);
    return null;
  }
}
