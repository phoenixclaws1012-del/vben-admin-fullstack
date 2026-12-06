import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import * as bcrypt from 'bcryptjs';
import { Repository } from 'typeorm';

import { firstInt, firstString } from '../../common/query.util';
import { UserEntity } from './user.entity';

export interface UserListQuery {
  [key: string]: any;
}

@Injectable()
export class UsersService {
  constructor(
    @InjectRepository(UserEntity)
    private readonly repo: Repository<UserEntity>,
  ) {}

  async findById(id: string) {
    return this.repo.findOne({ where: { id } });
  }

  async findByUsername(username: string, withPassword = false) {
    if (withPassword) {
      return this.repo
        .createQueryBuilder('user')
        .addSelect('user.password')
        .where('user.username = :username', { username })
        .getOne();
    }
    return this.repo.findOne({ where: { username } });
  }

  async list(query: UserListQuery) {
    const page = Math.max(1, firstInt(query.page, 1));
    const pageSize = Math.min(200, Math.max(1, firstInt(query.pageSize, 20)));
    const qb = this.repo.createQueryBuilder('user');

    const name = firstString(query.name);
    if (name) qb.andWhere('user.name ILIKE :name', { name: `%${name}%` });

    const id = firstString(query.id);
    if (id) qb.andWhere('user.id = :id', { id });

    const remark = firstString(query.remark);
    if (remark)
      qb.andWhere('user.remark ILIKE :remark', { remark: `%${remark}%` });

    const deptId = firstString(query.deptId);
    if (deptId) qb.andWhere('user.dept_id = :deptId', { deptId });

    const status = firstString(query.status);
    if (['0', '1'].includes(status))
      qb.andWhere('user.status = :status', { status: Number(status) });

    const gender = firstString(query.gender);
    if (['0', '1', '2'].includes(gender))
      qb.andWhere('user.gender = :gender', { gender: Number(gender) });

    const startTime = firstString(query.startTime);
    if (startTime)
      qb.andWhere('user.create_time >= :startTime', { startTime });

    const endTime = firstString(query.endTime);
    if (endTime) qb.andWhere('user.create_time <= :endTime', { endTime });

    qb.orderBy('user.create_time', 'DESC');
    const [items, total] = await qb
      .skip((page - 1) * pageSize)
      .take(pageSize)
      .getManyAndCount();

    return {
      items: items.map((item) => this.toListItem(item)),
      total,
    };
  }

  async create(body: Record<string, any>) {
    const name = String(body?.name ?? '').trim();
    if (!name) {
      throw new BadRequestException('用户名称不能为空');
    }
    let username = String(body?.username ?? '').trim();
    if (!username) {
      username = `user_${Date.now()}`;
    }
    if (await this.repo.findOne({ where: { username } })) {
      throw new BadRequestException('登录账号已存在');
    }
    const password = await bcrypt.hash(String(body?.password ?? '123456'), 10);
    const entity = this.repo.create({
      username,
      password,
      name,
      gender: Number(body?.gender ?? 0),
      status: Number(body?.status ?? 1),
      deptId: body?.deptId ?? null,
      remark: body?.remark ?? null,
      roles: Array.isArray(body?.roles) ? body.roles : ['user'],
      homePath: body?.homePath ?? '/dashboard/workspace',
    });
    const saved = await this.repo.save(entity);
    return this.toListItem(saved);
  }

  async update(id: string, body: Record<string, any>) {
    const user = await this.repo.findOne({ where: { id } });
    if (!user) throw new NotFoundException('用户不存在');

    if (body?.name !== undefined) user.name = String(body.name).trim();
    if (body?.gender !== undefined) user.gender = Number(body.gender);
    if (body?.status !== undefined) user.status = Number(body.status);
    if (body?.deptId !== undefined) user.deptId = body.deptId || null;
    if (body?.remark !== undefined) user.remark = body.remark || null;
    if (body?.homePath !== undefined) user.homePath = body.homePath;
    if (Array.isArray(body?.roles)) user.roles = body.roles;
    if (body?.password) {
      user.password = await bcrypt.hash(String(body.password), 10);
    }
    if (body?.username && body.username !== user.username) {
      const exists = await this.repo.findOne({
        where: { username: body.username },
      });
      if (exists) throw new BadRequestException('登录账号已存在');
      user.username = body.username;
    }
    const saved = await this.repo.save(user);
    return this.toListItem(saved);
  }

  async remove(id: string, currentUserId: string) {
    if (id === currentUserId) {
      throw new BadRequestException('不能删除当前登录用户');
    }
    const user = await this.repo.findOne({ where: { id } });
    if (!user) throw new NotFoundException('用户不存在');
    await this.repo.remove(user);
    return null;
  }

  private toListItem(user: UserEntity) {
    return {
      id: user.id,
      username: user.username,
      name: user.name,
      gender: user.gender,
      status: user.status,
      deptId: user.deptId,
      remark: user.remark,
      roles: user.roles,
      homePath: user.homePath,
      createTime: user.createTime,
    };
  }
}
