import type { AuthUser } from '../../common/current-user.decorator';

import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';

import { firstInt, firstString } from '../../common/query.util';
import { DeptEntity } from '../depts/dept.entity';
import { UserEntity } from '../users/user.entity';
import { CreateRoleDto } from './dto/create-role.dto';
import { RoleListQueryDto } from './dto/role-list-query.dto';
import { UpdateRoleDto } from './dto/update-role.dto';
import { RoleEntity } from './role.entity';

/**
 * 角色服务：负责角色查询、创建、修改与删除。
 */
@Injectable()
export class RolesService {
  constructor(
    @InjectRepository(RoleEntity)
    private readonly repo: Repository<RoleEntity>,
    @InjectRepository(UserEntity)
    private readonly userRepo: Repository<UserEntity>,
    @InjectRepository(DeptEntity)
    private readonly deptRepo: Repository<DeptEntity>,
  ) {}

  /**
   * 创建角色。
   *
   * @param body 角色信息与权限 ID 列表
   * @param operator 当前登录用户，仅超级管理员可配置数据范围
   */
  async create(body: CreateRoleDto, operator: AuthUser) {
    const isSuper = this.isSuper(operator);
    const dataScope = this.normalizeDataScope(body?.dataScope);
    if (!isSuper && dataScope !== 5) {
      throw new ForbiddenException('仅超级管理员可配置数据范围');
    }
    if (!isSuper && body?.deptIds?.length) {
      throw new ForbiddenException('仅超级管理员可配置可见部门');
    }
    const deptIds = this.normalizeDeptIds(dataScope, body?.deptIds);
    await this.assertDeptsExist(deptIds);

    const name = String(body?.name ?? '').trim();
    if (!name) throw new BadRequestException('角色名称不能为空');
    let code = String(body?.code ?? '').trim();
    if (!code) {
      code = `role_${Date.now()}`;
    }
    if (code === 'super' && !isSuper) {
      throw new ForbiddenException('仅超级管理员可创建超级管理员角色');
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
      dataScope,
      deptIds,
    });
    return this.repo.save(entity);
  }

  /** 查询全部角色，按创建时间升序 */
  async findAll() {
    return this.repo.find({
      where: { status: 1 },
      order: { createTime: 'ASC' },
    });
  }

  /**
   * 查询当前操作人可分配的角色。
   *
   * 非超级管理员只能分配“仅本人”数据范围的角色，避免通过角色赋值提权。
   *
   * @param operator 当前登录用户
   */
  async findAllAssignable(operator: AuthUser) {
    const roles = await this.findAll();
    if (this.isSuper(operator)) return roles;
    const own = new Set(operator.roles);
    return roles.filter(
      (role) =>
        role.code !== 'super' &&
        (Number(role.dataScope) === 5 || own.has(role.code)),
    );
  }

  /**
   * 按角色编码批量查询角色。
   *
   * @param codes 角色编码列表
   */
  async findByCodes(codes: string[]) {
    if (!codes?.length) return [];
    const all = await this.repo.find();
    return all.filter((role) => codes.includes(role.code));
  }

  /**
   * 分页查询角色列表。
   *
   * @param query 查询参数
   */
  async list(query: RoleListQueryDto) {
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
    if (startTime) qb.andWhere('role.create_time >= :startTime', { startTime });
    const endTime = firstString(query.endTime);
    if (endTime) qb.andWhere('role.create_time <= :endTime', { endTime });

    qb.orderBy('role.create_time', 'DESC').addOrderBy('role.id', 'ASC');
    const [items, total] = await qb
      .skip((page - 1) * pageSize)
      .take(pageSize)
      .getManyAndCount();

    return { items, total };
  }

  /**
   * 删除角色；内置 super 角色或仍被用户引用的角色不可删除。
   *
   * @param id 角色 ID
   */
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

  /**
   * 更新角色；super 角色状态会被强制为启用。
   *
   * @param id 角色 ID
   * @param body 待更新字段
   * @param operator 当前登录用户，仅超级管理员可配置数据范围
   */
  async update(id: string, body: UpdateRoleDto, operator: AuthUser) {
    const role = await this.repo.findOne({ where: { id } });
    if (!role) throw new NotFoundException('角色不存在');
    const isSuper = this.isSuper(operator);
    if (!isSuper && role.code === 'super') {
      throw new ForbiddenException('仅超级管理员可修改超级管理员角色');
    }
    if (
      body?.dataScope !== undefined &&
      !isSuper &&
      Number(body.dataScope) !== Number(role.dataScope)
    ) {
      throw new ForbiddenException('仅超级管理员可配置数据范围');
    }
    if (
      body?.deptIds !== undefined &&
      !isSuper &&
      !this.sameIds(body.deptIds, role.deptIds ?? [])
    ) {
      throw new ForbiddenException('仅超级管理员可配置可见部门');
    }

    if (body?.name !== undefined) role.name = String(body.name).trim();
    if (body?.status !== undefined) role.status = Number(body.status);
    if (body?.remark !== undefined) role.remark = body.remark || null;
    if (Array.isArray(body?.permissions)) {
      role.permissions = body.permissions.map(String);
    }
    if (body?.dataScope !== undefined || body?.deptIds !== undefined) {
      const dataScope = this.normalizeDataScope(
        body.dataScope === undefined ? role.dataScope : body.dataScope,
      );
      const deptIds = this.normalizeDeptIds(
        dataScope,
        body.deptIds === undefined ? role.deptIds : body.deptIds,
      );
      await this.assertDeptsExist(deptIds);
      role.dataScope = dataScope;
      role.deptIds = deptIds;
    }
    if (role.code === 'super') {
      // 内置超管始终拥有全部数据范围，避免误配置造成界面与行为不一致
      role.status = 1;
      role.dataScope = 1;
      role.deptIds = [];
    }
    return this.repo.save(role);
  }

  /** 校验部门 ID 均存在 */
  private async assertDeptsExist(ids: string[]) {
    if (ids.length === 0) return;
    const count = await this.deptRepo.count({ where: { id: In(ids) } });
    if (count !== ids.length) {
      throw new BadRequestException('数据范围包含不存在的部门');
    }
  }

  /** 判断操作人是否超级管理员 */
  private isSuper(operator: AuthUser): boolean {
    return operator?.roles?.includes('super') ?? false;
  }

  /** 校验并归一化数据范围 */
  private normalizeDataScope(value?: number): 1 | 2 | 3 | 4 | 5 {
    const scope = Number(value ?? 5);
    if (![1, 2, 3, 4, 5].includes(scope)) {
      throw new BadRequestException('数据范围不合法');
    }
    return scope as 1 | 2 | 3 | 4 | 5;
  }

  /** 仅自定义部门范围保留部门列表 */
  private normalizeDeptIds(dataScope: number, ids?: string[]): string[] {
    if (dataScope !== 2) return [];
    const unique = [
      ...new Set((ids ?? []).map((id) => String(id).trim()).filter(Boolean)),
    ];
    if (unique.length === 0) {
      throw new BadRequestException('自定义数据范围至少选择一个部门');
    }
    return unique;
  }

  /** 比较两个部门 ID 集合是否一致（忽略顺序与重复） */
  private sameIds(left: string[], right: string[]): boolean {
    const normalize = (ids: string[]) =>
      [...new Set(ids.map(String))].toSorted();
    const a = normalize(left);
    const b = normalize(right);
    return a.length === b.length && a.every((id, index) => id === b[index]);
  }
}
