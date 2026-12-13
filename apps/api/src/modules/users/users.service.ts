import type { AuthUser } from '../../common/current-user.decorator';

import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import * as bcrypt from 'bcryptjs';
import { In, Repository } from 'typeorm';

import { SystemConfigService } from '../config/config.service';
import { DataScopeService } from '../data-scope/data-scope.service';
import { DeptEntity } from '../depts/entities/dept.entity';
import { PostEntity } from '../posts/entities/post.entity';
import { RoleEntity } from '../roles/entities/role.entity';
import { CreateUserDto } from './dto/create-user.dto';
import { UpdateUserDto } from './dto/update-user.dto';
import { UserEntity } from './entities/user.entity';
import { UsersQueryService } from './users-query.service';
import { toUserListItem } from './users-view';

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
    @InjectRepository(PostEntity)
    private readonly postRepo: Repository<PostEntity>,
    private readonly dataScope: DataScopeService,
    private readonly configs: SystemConfigService,
    private readonly query: UsersQueryService,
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
    const resolved = await this.configs.resolvePassword(
      'init',
      body?.password,
      username,
    );
    const password = await bcrypt.hash(resolved.password, 10);
    const initPolicy = await this.configs.initPasswordPolicy('init');
    const roles = Array.isArray(body?.roles) ? body.roles : ['user'];
    await this.assertAssignableRoles(roles);
    await this.assertRoleAssignmentAllowed(roles, operator);
    const postIds = await this.resolvePostIds(body?.postIds);
    const entity = this.repo.create({
      username,
      password,
      name,
      gender: Number(body?.gender ?? 0),
      status: Number(body?.status ?? 1),
      deptId: body?.deptId ?? null,
      remark: body?.remark ?? null,
      roles,
      postIds,
      homePath: body?.homePath ?? '/dashboard/workspace',
      // 按参数配置决定是否要求首次登录改密
      mustChangePassword: initPolicy.forceChange,
    });
    const saved = await this.repo.save(entity);
    return {
      ...toUserListItem(saved),
      // 随机密码只在创建响应里出现一次
      ...(resolved.generated ? { initialPassword: resolved.password } : {}),
    };
  }

  /**
   * 查询用户详情，返回部门名称与角色名称。
   *
   * @param id 用户 ID
   * @param operator 当前登录用户，用于数据范围校验
   */
  async detail(id: string, operator: AuthUser) {
    const user = await this.repo.findOne({ where: { id } });
    if (!user) throw new NotFoundException('用户不存在');
    const scope = await this.dataScope.resolve(operator);
    this.dataScope.assertUserAccessible(scope, user);
    const [item] = await this.query.decorate([user]);
    return item;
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
   * 批量查询「谁是哪些部门的负责人」。
   *
   * 供批量停用/删除前统一提示使用。只返回当前操作人数据范围内、
   * 且确实担任负责人的用户，范围外用户静默忽略，避免泄露部门名。
   *
   * @param ids 用户 ID 列表
   * @param operator 当前登录用户
   */
  async leaderDeptImpacts(ids: string[], operator: AuthUser) {
    const unique = [...new Set(ids)];
    if (unique.length === 0) return [];
    const scope = await this.dataScope.resolve(operator);
    const users = await this.repo.find({ where: { id: In(unique) } });
    const accessible = users.filter(
      (user) =>
        // 本人不会被批量停用/删除，提示里也无意义
        user.id !== operator.id && this.dataScope.canAccessUser(scope, user),
    );
    const ledMap = await this.leaderDeptMap(accessible.map((user) => user.id));
    const idOrder = new Map(unique.map((id, index) => [id, index]));
    return accessible
      .filter((user) => (ledMap.get(user.id)?.length ?? 0) > 0)
      .toSorted((a, b) => (idOrder.get(a.id) ?? 0) - (idOrder.get(b.id) ?? 0))
      .map((user) => ({
        userId: user.id,
        userName: user.name,
        deptNames: ledMap.get(user.id) ?? [],
      }));
  }

  /**
   * 查询一批用户分别担任哪些部门的负责人。
   *
   * @param userIds 用户 ID 列表
   */
  async leaderDeptMap(userIds: string[]) {
    const map = new Map<string, string[]>();
    if (userIds.length === 0) return map;
    const depts = await this.deptRepo.find({
      where: { leaderId: In(userIds) },
      select: ['name', 'leaderId'],
    });
    for (const dept of depts) {
      if (!dept.leaderId) continue;
      const names = map.get(dept.leaderId) ?? [];
      names.push(dept.name);
      map.set(dept.leaderId, names);
    }
    return map;
  }

  /**
   * 查询指定用户担任负责人的部门。
   *
   * 用于编辑用户时提示「转部门 / 停用」会影响的部门，编辑前先做数据范围校验。
   *
   * @param id 用户 ID
   * @param operator 当前登录用户
   */
  async leaderDepts(id: string, operator: AuthUser) {
    await this.detail(id, operator);
    const depts = await this.deptRepo.find({
      order: { sort: 'ASC' },
      select: ['id', 'name'],
      where: { leaderId: id },
    });
    return depts.map((dept) => ({ id: dept.id, name: dept.name }));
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
    const ledDepts = await this.deptRepo.find({
      where: { leaderId: id },
      select: ['name'],
    });
    if (ledDepts.length > 0) {
      throw new BadRequestException(
        `该用户是部门「${ledDepts.map((dept) => dept.name).join('、')}」的负责人，请先更换负责人`,
      );
    }
    await this.repo.remove(user);
    return null;
  }

  /**
   * 管理员重置用户密码。
   *
   * 不传密码时按系统重置密码策略取固定值或随机生成；随机密码只在本次
   * 响应中返回一次，之后无法再次查看。
   *
   * @param id 用户 ID
   * @param password 调用方指定的新密码
   * @param operator 当前操作人
   */
  async resetPassword(
    id: string,
    password: string | undefined,
    operator: AuthUser,
  ) {
    const user = await this.repo.findOne({ where: { id } });
    if (!user) throw new NotFoundException('用户不存在');
    const scope = await this.dataScope.resolve(operator);
    this.dataScope.assertUserAccessible(scope, user);

    const resolved = await this.configs.resolvePassword(
      'reset',
      password,
      user.username,
    );
    const policy = await this.configs.initPasswordPolicy('reset');
    user.password = await bcrypt.hash(resolved.password, 10);
    user.mustChangePassword = policy.forceChange;
    await this.repo.save(user);

    return {
      generated: resolved.generated,
      ...(resolved.generated ? { initialPassword: resolved.password } : {}),
    };
  }

  /**
   * 校验并归一化用户岗位：必须存在且启用，重复 ID 自动去重。
   *
   * @param postIds 待分配的岗位 ID
   */
  async resolvePostIds(postIds?: string[]) {
    if (!Array.isArray(postIds) || postIds.length === 0) return [];
    const unique = [...new Set(postIds)];
    const posts = await this.postRepo.find({ where: { id: In(unique) } });
    if (posts.length !== unique.length) {
      throw new BadRequestException('岗位不存在或已被删除');
    }
    const disabled = posts.filter((post) => post.status !== 1);
    if (disabled.length > 0) {
      throw new BadRequestException(
        `岗位「${disabled.map((post) => post.name).join('、')}」已停用，请重新选择`,
      );
    }
    return unique;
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
    if (body?.postIds !== undefined) {
      user.postIds = await this.resolvePostIds(body.postIds);
    }
    if (body?.password) {
      await this.configs.assertPasswordStrength(body.password, user.username);
      user.password = await bcrypt.hash(String(body.password), 10);
      // 管理员重置密码后，按参数配置决定是否要求下次登录改密
      const resetPolicy = await this.configs.initPasswordPolicy('reset');
      user.mustChangePassword = resetPolicy.forceChange;
    }
    if (body?.username && body.username !== user.username) {
      const exists = await this.repo.findOne({
        where: { username: body.username },
      });
      if (exists) throw new BadRequestException('登录账号已存在');
      user.username = body.username;
    }
    const saved = await this.repo.save(user);
    return toUserListItem(saved);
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
    await this.repo.update(id, {
      password,
      mustChangePassword,
      passwordUpdatedAt: new Date(),
    });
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
   * 校验操作人是否有权分配这些角色。
   *
   * 控制器已有同类校验，这里再做一层服务级兜底，避免批量导入等
   * 绕过控制器直接调用 create 的入口造成提权。
   *
   * @param roles 待分配角色编码
   * @param operator 当前操作人
   */
  private async assertRoleAssignmentAllowed(
    roles: string[],
    operator: AuthUser,
  ) {
    if (roles.includes('super') && !operator.roles?.includes('super')) {
      throw new ForbiddenException('只有超级管理员可以分配超级管理员角色');
    }
    const scope = await this.dataScope.resolve(operator);
    if (scope.all) return;
    const own = new Set(operator.roles);
    const targets = await this.roleRepo.find({
      where: { code: In([...new Set(roles)]) },
    });
    const unsafe = targets.filter(
      (role) =>
        role.code !== 'super' &&
        Number(role.dataScope) !== 5 &&
        !own.has(role.code),
    );
    if (unsafe.length > 0) {
      throw new ForbiddenException('不能分配超出自身数据范围的角色');
    }
  }
}
