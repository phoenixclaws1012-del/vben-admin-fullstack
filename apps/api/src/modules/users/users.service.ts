import type { AuthUser } from '../../common/current-user.decorator';

import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import * as bcrypt from 'bcryptjs';
import { In, Repository } from 'typeorm';

import { firstInt, firstString } from '../../common/query.util';
import { DataScopeService } from '../data-scope/data-scope.service';
import { DeptEntity } from '../depts/dept.entity';
import { RoleEntity } from '../roles/role.entity';
import { CreateUserDto } from './dto/create-user.dto';
import { UpdateUserDto } from './dto/update-user.dto';
import { UserListQueryDto } from './dto/user-list-query.dto';
import { UserEntity } from './user.entity';

/** 用户列表查询参数 */
export type UserListQuery = UserListQueryDto;

/**
 * 用户服务：负责用户查询、创建、修改与删除。
 */
@Injectable()
export class UsersService {
  constructor(
    @InjectRepository(UserEntity)
    private readonly repo: Repository<UserEntity>,
    @InjectRepository(DeptEntity)
    private readonly deptRepo: Repository<DeptEntity>,
    @InjectRepository(RoleEntity)
    private readonly roleRepo: Repository<RoleEntity>,
    private readonly dataScope: DataScopeService,
  ) {}

  /**
   * 创建用户，密码使用 bcrypt 加密。
   *
   * 非全部数据范围的操作人只能在自己可见部门下建用户。
   *
   * @param body 用户信息
   * @param operator 当前登录用户
   */
  async create(body: CreateUserDto, operator: AuthUser) {
    const scope = await this.dataScope.resolve(operator);
    if (!scope.all) {
      this.dataScope.assertDeptAccessible(
        scope,
        body?.deptId,
        '只能在自己可见的部门下创建用户',
      );
    }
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
    if (!body?.password) {
      throw new BadRequestException('请设置初始密码');
    }
    const password = await bcrypt.hash(String(body.password), 10);
    const roles = Array.isArray(body?.roles) ? body.roles : ['user'];
    await this.assertAssignableRoles(roles);
    const entity = this.repo.create({
      username,
      password,
      name,
      gender: Number(body?.gender ?? 0),
      status: Number(body?.status ?? 1),
      deptId: body?.deptId ?? null,
      remark: body?.remark ?? null,
      roles,
      homePath: body?.homePath ?? '/dashboard/workspace',
      // 管理员设置的初始密码，用户首次登录后必须修改
      mustChangePassword: true,
    });
    const saved = await this.repo.save(entity);
    return this.toListItem(saved);
  }

  /**
   * 按 ID 查询用户。
   *
   * @param id 用户 ID
   */
  async findById(id: string) {
    return this.repo.findOne({ where: { id } });
  }

  /**
   * 按 ID 查询用户，并显式带出密码字段。
   *
   * @param id 用户 ID
   */
  async findByIdWithPassword(id: string) {
    return this.repo
      .createQueryBuilder('user')
      .addSelect('user.password')
      .where('user.id = :id', { id })
      .getOne();
  }

  /**
   * 按用户名查询用户。
   *
   * @param username 登录用户名
   * @param withPassword 是否一并查询密码字段，登录校验时需要
   */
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

  /**
   * 按编码查询角色实体。
   *
   * @param codes 角色编码列表
   */
  async findRolesByCodes(codes: string[]): Promise<RoleEntity[]> {
    if (!codes?.length) return [];
    return this.roleRepo.find({ where: { code: In(codes) } });
  }

  /**
   * 分页查询用户列表。
   *
   * 支持按姓名、ID、备注、部门、状态、性别和创建时间范围筛选。
   *
   * @param query 查询参数
   * @param operator 当前登录用户，用于数据范围过滤
   */
  async list(query: UserListQuery, operator: AuthUser) {
    const page = Math.max(1, firstInt(query.page, 1));
    const pageSize = Math.min(200, Math.max(1, firstInt(query.pageSize, 20)));
    const qb = this.repo.createQueryBuilder('user');

    const scope = await this.dataScope.resolve(operator);
    if (!this.dataScope.applyUserQuery(qb, 'user', scope)) {
      return { items: [], total: 0 };
    }

    const name = firstString(query.name);
    if (name) qb.andWhere('user.name ILIKE :name', { name: `%${name}%` });

    const username = firstString(query.username);
    if (username)
      qb.andWhere('user.username ILIKE :username', {
        username: `%${username}%`,
      });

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
    if (startTime) qb.andWhere('user.create_time >= :startTime', { startTime });

    const endTime = firstString(query.endTime);
    if (endTime) qb.andWhere('user.create_time <= :endTime', { endTime });

    qb.orderBy('user.create_time', 'DESC').addOrderBy('user.id', 'ASC');
    const [items, total] = await qb
      .skip((page - 1) * pageSize)
      .take(pageSize)
      .getManyAndCount();

    const deptMap = await this.buildDeptMap(items);
    const roleMap = await this.buildRoleMap(items);

    return {
      items: items.map((item) => this.toListItem(item, deptMap, roleMap)),
      total,
    };
  }

  /**
   * 删除用户。
   *
   * @param id 待删除用户 ID
   * @param operator 当前登录用户，禁止删除自己并校验数据范围
   */
  async remove(id: string, operator: AuthUser) {
    if (id === operator.id) {
      throw new BadRequestException('不能删除当前登录用户');
    }
    const user = await this.repo.findOne({ where: { id } });
    if (!user) throw new NotFoundException('用户不存在');
    const scope = await this.dataScope.resolve(operator);
    this.dataScope.assertUserAccessible(scope, user);
    await this.repo.remove(user);
    return null;
  }

  /**
   * 将角色编码转换为角色名称，未知编码原样返回。
   *
   * @param codes 角色编码列表
   */
  async roleNames(codes: string[]): Promise<string[]> {
    if (!codes?.length) return [];
    const roles = await this.roleRepo.find({ where: { code: In(codes) } });
    const map = new Map(roles.map((role) => [role.code, role.name]));
    return codes.map((code) => map.get(code) ?? code);
  }

  /**
   * 保存用户实体。
   *
   * @param user 用户实体
   */
  async save(user: UserEntity) {
    return this.repo.save(user);
  }

  /**
   * 更新用户信息，传入密码时会重新加密。
   *
   * @param id 用户 ID
   * @param body 待更新字段
   * @param operator 当前登录用户，用于数据范围校验
   */
  async update(id: string, body: UpdateUserDto, operator: AuthUser) {
    const user = await this.repo.findOne({ where: { id } });
    if (!user) throw new NotFoundException('用户不存在');
    const scope = await this.dataScope.resolve(operator);
    this.dataScope.assertUserAccessible(scope, user);
    if (body?.deptId !== undefined && !scope.all) {
      this.dataScope.assertDeptAccessible(
        scope,
        body.deptId,
        '无权把用户移动到该部门',
      );
    }

    if (body?.name !== undefined) {
      const name = String(body.name).trim();
      if (!name) throw new BadRequestException('用户名称不能为空');
      user.name = name;
    }
    if (body?.gender !== undefined) user.gender = Number(body.gender);
    if (body?.status !== undefined) user.status = Number(body.status);
    if (body?.deptId !== undefined) user.deptId = body.deptId || null;
    if (body?.remark !== undefined) user.remark = body.remark || null;
    if (body?.homePath !== undefined) user.homePath = body.homePath;
    if (Array.isArray(body?.roles)) {
      await this.assertAssignableRoles(body.roles);
      user.roles = body.roles;
    }
    if (body?.password) {
      user.password = await bcrypt.hash(String(body.password), 10);
      // 管理员重置密码后，用户下次登录必须自行修改
      user.mustChangePassword = true;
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

  /**
   * 更新用户密码（传入前需完成加密）。
   *
   * @param id 用户 ID
   * @param password 加密后的密码
   * @param mustChangePassword 是否仍需在下次登录后修改密码
   */
  async updatePassword(
    id: string,
    password: string,
    mustChangePassword = false,
  ) {
    await this.repo.update(id, { password, mustChangePassword });
  }

  /**
   * 校验角色编码是否存在且启用，避免写入无效角色。
   *
   * @param roles 待分配的角色编码
   */
  private async assertAssignableRoles(roles?: string[]) {
    if (!Array.isArray(roles) || roles.length === 0) return;
    const unique = [...new Set(roles)];
    const found = await this.roleRepo.find({ where: { code: In(unique) } });
    const map = new Map(found.map((role) => [role.code, role]));
    const missing = unique.filter((code) => !map.has(code));
    if (missing.length > 0) {
      throw new BadRequestException(`角色不存在：${missing.join('、')}`);
    }
    const disabled = unique.filter((code) => map.get(code)?.status !== 1);
    if (disabled.length > 0) {
      throw new BadRequestException(`角色已禁用：${disabled.join('、')}`);
    }
  }

  /**
   * 批量查询用户所属部门名称，避免前端只显示部门 ID。
   *
   * @param users 当前页用户
   */
  private async buildDeptMap(users: UserEntity[]) {
    const ids = [
      ...new Set(
        users
          .map((user) => user.deptId)
          .filter((id): id is string => Boolean(id)),
      ),
    ];
    const map = new Map<string, string>();
    if (ids.length === 0) return map;
    const depts = await this.deptRepo.find({ where: { id: In(ids) } });
    for (const dept of depts) {
      map.set(dept.id, dept.name);
    }
    return map;
  }

  /**
   * 批量查询角色名称，用于列表与详情展示。
   *
   * @param users 当前页用户
   */
  private async buildRoleMap(users: UserEntity[]) {
    const codes = [...new Set(users.flatMap((user) => user.roles ?? []))];
    const map = new Map<string, string>();
    if (codes.length === 0) return map;
    const roles = await this.roleRepo.find({ where: { code: In(codes) } });
    for (const role of roles) {
      map.set(role.code, role.name);
    }
    return map;
  }

  /**
   * 转换为列表返回结构，过滤掉密码等敏感字段。
   *
   * @param user 用户实体
   * @param deptMap 部门 ID 到名称的映射
   * @param roleMap 角色编码到名称的映射
   */
  private toListItem(
    user: UserEntity,
    deptMap?: Map<string, string>,
    roleMap?: Map<string, string>,
  ) {
    const roleCodes = user.roles ?? [];
    return {
      id: user.id,
      username: user.username,
      name: user.name,
      gender: user.gender,
      status: user.status,
      deptId: user.deptId,
      deptName: user.deptId ? (deptMap?.get(user.deptId) ?? null) : null,
      remark: user.remark,
      roles: roleCodes,
      roleNames: roleCodes.map((code) => roleMap?.get(code) ?? code),
      homePath: user.homePath,
      mustChangePassword: user.mustChangePassword,
      createTime: user.createTime,
    };
  }
}
