import type { AuthUser } from '../../common/current-user.decorator';
import type { CsvCell } from '../csv/csv-core';

import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import * as bcrypt from 'bcryptjs';
import { In, Repository } from 'typeorm';
import * as XLSX from 'xlsx';

import { formatDateTime } from '../../common/date.util';
import {
  PASSWORD_PATTERN,
  PASSWORD_POLICY_MESSAGE,
} from '../../common/password-policy';
import { firstBool, firstInt, firstString } from '../../common/query.util';
import { SystemConfigService } from '../config/config.service';
import {
  parseCsvAsync,
  readCsvRows,
  serializeCsvAsync,
} from '../csv/csv-engine';
import { DataScopeService } from '../data-scope/data-scope.service';
import { DeptEntity } from '../depts/entities/dept.entity';
import { PostEntity } from '../posts/entities/post.entity';
import { RoleEntity } from '../roles/entities/role.entity';
import { CreateUserDto } from './dto/create-user.dto';
import { UpdateUserDto } from './dto/update-user.dto';
import { UserListQueryDto } from './dto/user-list-query.dto';
import { UserEntity } from './entities/user.entity';

/** 单次导出的最大行数 */
const EXPORT_MAX_ROWS = 5000;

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
    @InjectRepository(PostEntity)
    private readonly postRepo: Repository<PostEntity>,
    private readonly dataScope: DataScopeService,
    private readonly configs: SystemConfigService,
  ) {}

  /**
   * 批量删除用户。
   *
   * 跳过当前登录用户，并逐个校验数据范围。
   *
   * @param ids 用户 ID 列表
   * @param operator 当前操作人
   */
  async batchRemove(ids: string[], operator: AuthUser) {
    const unique = [...new Set(ids)];
    const scope = await this.dataScope.resolve(operator);
    const users = await this.repo.find({ where: { id: In(unique) } });
    const map = new Map(users.map((user) => [user.id, user]));
    // 负责人不能直接删除，否则部门负责人会静默丢失
    const ledMap = await this.buildLeaderDeptMap(unique);
    const errors: Array<{ id: string; message: string }> = [];
    let success = 0;

    for (const id of unique) {
      const user = map.get(id);
      if (!user) {
        errors.push({ id, message: '用户不存在' });
        continue;
      }
      if (user.id === operator.id) {
        errors.push({ id, message: '不能删除当前登录用户' });
        continue;
      }
      const ledDepts = ledMap.get(id);
      try {
        this.dataScope.assertUserAccessible(scope, user);
        if (ledDepts?.length) {
          throw new BadRequestException(
            `该用户是部门「${ledDepts.join('、')}」的负责人，请先更换负责人`,
          );
        }
        await this.repo.remove(user);
        success += 1;
      } catch (error) {
        errors.push({ id, message: this.errorMessage(error) });
      }
    }
    return { total: unique.length, success, failed: errors.length, errors };
  }

  /**
   * 批量调整用户部门。
   *
   * 目标部门必须存在且处于启用状态，并在操作人数据范围内；
   * 源用户逐个校验，允许部分成功，已在目标部门的用户按成功计入。
   *
   * @param ids 用户 ID 列表
   * @param deptId 目标部门 ID
   * @param operator 当前操作人
   */
  async batchUpdateDept(ids: string[], deptId: string, operator: AuthUser) {
    const unique = [...new Set(ids)];
    const scope = await this.dataScope.resolve(operator);
    const dept = await this.deptRepo.findOne({ where: { id: deptId } });
    if (!dept) {
      throw new BadRequestException('目标部门不存在');
    }
    if (dept.status !== 1) {
      throw new BadRequestException('目标部门已停用，无法调整');
    }
    this.dataScope.assertDeptAccessible(
      scope,
      deptId,
      '无权把用户调整到该部门',
    );
    const users = await this.repo.find({ where: { id: In(unique) } });
    const map = new Map(users.map((user) => [user.id, user]));
    const errors: Array<{ id: string; message: string }> = [];
    let success = 0;

    for (const id of unique) {
      const user = map.get(id);
      if (!user) {
        errors.push({ id, message: '用户不存在' });
        continue;
      }
      try {
        this.dataScope.assertUserAccessible(scope, user);
        if (user.deptId !== deptId) {
          await this.repo.update(id, { deptId });
        }
        success += 1;
      } catch (error) {
        errors.push({ id, message: this.errorMessage(error) });
      }
    }
    return { total: unique.length, success, failed: errors.length, errors };
  }

  /**
   * 批量设置用户岗位（整体覆盖原岗位）。
   *
   * 岗位需存在且启用；逐个校验数据范围，允许部分成功。
   *
   * @param ids 用户 ID 列表
   * @param postIds 目标岗位 ID 列表，空数组表示清空
   * @param operator 当前登录用户
   */
  async batchUpdatePosts(
    ids: string[],
    postIds: string[] | undefined,
    operator: AuthUser,
  ) {
    const unique = [...new Set(ids)];
    const targetPosts = await this.resolvePostIds(postIds ?? []);
    const scope = await this.dataScope.resolve(operator);
    const users = await this.repo.find({ where: { id: In(unique) } });
    const map = new Map(users.map((user) => [user.id, user]));
    const errors: Array<{ id: string; message: string }> = [];
    let success = 0;

    for (const id of unique) {
      const user = map.get(id);
      if (!user) {
        errors.push({ id, message: '用户不存在' });
        continue;
      }
      try {
        this.dataScope.assertUserAccessible(scope, user);
        await this.repo.update(id, { postIds: targetPosts });
        success += 1;
      } catch (error) {
        errors.push({ id, message: this.errorMessage(error) });
      }
    }
    return { total: unique.length, success, failed: errors.length, errors };
  }

  /**
   * 批量修改用户状态。
   *
   * 逐个校验数据范围并统计成功/失败，允许部分成功。
   *
   * @param ids 用户 ID 列表
   * @param status 目标状态
   * @param operator 当前操作人
   */
  async batchUpdateStatus(ids: string[], status: 0 | 1, operator: AuthUser) {
    const unique = [...new Set(ids)];
    const scope = await this.dataScope.resolve(operator);
    const users = await this.repo.find({ where: { id: In(unique) } });
    const map = new Map(users.map((user) => [user.id, user]));
    const errors: Array<{ id: string; message: string }> = [];
    let success = 0;

    for (const id of unique) {
      const user = map.get(id);
      if (!user) {
        errors.push({ id, message: '用户不存在' });
        continue;
      }
      if (user.id === operator.id) {
        errors.push({ id, message: '不能修改当前登录用户的状态' });
        continue;
      }
      try {
        this.dataScope.assertUserAccessible(scope, user);
        await this.repo.update(id, { status });
        success += 1;
      } catch (error) {
        errors.push({ id, message: this.errorMessage(error) });
      }
    }
    return { total: unique.length, success, failed: errors.length, errors };
  }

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
      ...this.toListItem(saved),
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
    const deptMap = await this.buildDeptMap([user]);
    const roleMap = await this.buildRoleMap([user]);
    const postMap = await this.buildPostMap([user]);
    return this.toListItem(user, deptMap, roleMap, postMap);
  }

  /**
   * 分批导出用户，供流式写文件使用。
   *
   * 第一批带表头，后续批次只含数据行；最多 5000 条，数据权限与列表一致。
   * 每批独立查询部门与角色名称，避免一次性把整表加载进内存。
   *
   * @param query 查询参数
   * @param operator 当前登录用户
   * @param batchSize 每批条数
   */
  async *exportBatches(
    query: UserListQuery,
    operator: AuthUser,
    batchSize = 500,
  ): AsyncGenerator<CsvCell[][]> {
    const header = [
      '用户ID',
      '登录账号',
      '姓名',
      '性别',
      '状态',
      '部门',
      '角色',
      '岗位',
      '备注',
      '创建时间',
    ];
    const qb = await this.createListQuery(query, operator);
    if (!qb) {
      yield [header];
      return;
    }
    qb.orderBy('user.create_time', 'ASC').addOrderBy('user.id', 'ASC');

    const genderText: Record<number, string> = { 0: '未知', 1: '男', 2: '女' };
    const statusText: Record<number, string> = { 0: '禁用', 1: '启用' };
    const size = Math.max(1, Math.min(batchSize, EXPORT_MAX_ROWS));

    let offset = 0;
    let first = true;
    while (offset < EXPORT_MAX_ROWS) {
      const take = Math.min(size, EXPORT_MAX_ROWS - offset);
      const items = await qb.clone().skip(offset).take(take).getMany();
      if (items.length === 0) break;
      const deptMap = await this.buildDeptMap(items);
      const roleMap = await this.buildRoleMap(items);
      const postMap = await this.buildPostMap(items);
      const rows = items.map((item) => {
        const record = this.toListItem(item, deptMap, roleMap, postMap);
        return [
          record.id,
          record.username,
          record.name,
          genderText[record.gender] ?? '',
          statusText[record.status] ?? '',
          record.deptName ?? '',
          (record.roleNames ?? []).join('、'),
          (record.postNames ?? []).join('、'),
          record.remark ?? '',
          formatDateTime(item.createTime),
        ];
      });
      yield first ? [header, ...rows] : rows;
      first = false;
      offset += items.length;
      if (items.length < take) break;
    }
    if (first) yield [header];
  }

  /**
   * 按当前筛选条件导出用户 CSV。   *
   * 最多导出 5000 条，避免一次性占用过多内存；数据权限与列表一致。
   *
   * @param query 查询参数
   * @param operator 当前登录用户
   */
  async exportCsv(query: UserListQuery, operator: AuthUser) {
    const rows: CsvCell[][] = [];
    for await (const batch of this.exportBatches(query, operator)) {
      rows.push(...batch);
    }
    return serializeCsvAsync(rows);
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
   * 批量导入用户。
   *
   * 逐行校验并复用单条创建逻辑，保证部门数据权限、角色校验、密码强度
   * 与手工创建完全一致。允许部分成功，失败行返回行号和原因。
   *
   * @param buffer 上传的 CSV 文件内容
   * @param operator 当前登录用户
   */
  async importCsv(buffer: Buffer, operator: AuthUser) {
    const text = buffer.toString('utf8').replace(/^\uFEFF/, '');
    const rows = await parseCsvAsync(text);
    return this.importRows(rows, operator);
  }

  /**
   * 流式导入用户 CSV。
   *
   * 分块读取临时文件，累计到 201 行就停止并判定超限，不把整份文件
   * 读进内存；表头校验与逐行创建复用 `importRows`。
   *
   * @param path 上传的 CSV 临时文件路径
   * @param operator 当前登录用户
   */
  async importCsvFile(path: string, operator: AuthUser) {
    const { rows, truncated } = await readCsvRows(path, { maxRows: 201 });
    if (truncated) {
      throw new BadRequestException(
        '单次最多导入 200 条用户，请拆分文件后重试',
      );
    }
    return this.importRows(rows, operator);
  }

  /**
   * 批量导入用户（CSV 或 XLSX）。
   *
   * @param buffer 文件内容
   * @param filename 原始文件名
   * @param operator 当前登录用户
   */
  async importFile(buffer: Buffer, filename: string, operator: AuthUser) {
    const lower = filename.toLowerCase();
    if (lower.endsWith('.xlsx')) {
      const workbook = XLSX.read(buffer, { type: 'buffer' });
      const sheetName = workbook.SheetNames[0];
      if (!sheetName) {
        throw new BadRequestException('Excel 文件没有工作表');
      }
      const raw = XLSX.utils.sheet_to_json(workbook.Sheets[sheetName], {
        defval: '',
        header: 1,
      }) as unknown[][];
      const rows = raw
        .map((row) => row.map((cell) => this.cellText(cell).trim()))
        .filter((row) => row.some((cell) => cell !== ''));
      return this.importRows(rows, operator);
    }
    if (lower.endsWith('.csv')) {
      return this.importCsv(buffer, operator);
    }
    throw new BadRequestException('仅支持 CSV 或 XLSX 文件，请先下载模板');
  }

  /**
   * 用户导入模板 CSV。
   *
   * 模板只提供表头与一行示例，用户删除示例行后填写。
   */
  importTemplate() {
    const header = [
      '登录账号',
      '姓名',
      '初始密码',
      '部门名称',
      '角色编码',
      '岗位',
      '性别',
      '状态',
      '备注',
    ];
    const sample = [
      'zhangsan',
      '张三',
      'Abc12345',
      '研发中心',
      'user',
      '前端开发',
      '男',
      '启用',
      '示例行，导入前请删除；单行不超过 16KB',
    ];
    return `\uFEFF${[header.join(','), sample.map((v) => this.csvCell(v)).join(',')].join('\r\n')}\r\n`;
  }

  /** 生成 XLSX 导入模板。 */
  importTemplateXlsx() {
    const header = [
      '登录账号',
      '姓名',
      '初始密码',
      '部门名称',
      '角色编码',
      '岗位',
      '性别',
      '状态',
      '备注',
    ];
    const sample = [
      'zhangsan',
      '张三',
      'Abc12345',
      '研发中心',
      'user',
      '前端开发',
      '男',
      '启用',
      '示例行，导入前请删除；单行不超过 16KB',
    ];
    const sheet = XLSX.utils.aoa_to_sheet([header, sample]);
    sheet['!cols'] = header.map(() => ({ wch: 16 }));
    const book = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(book, sheet, '用户导入');
    return XLSX.write(book, { bookType: 'xlsx', type: 'buffer' }) as Buffer;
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
    const ledMap = await this.buildLeaderDeptMap(
      accessible.map((user) => user.id),
    );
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
    const qb = await this.createListQuery(query, operator);
    if (!qb) return { items: [], total: 0 };

    const [items, total] = await qb
      .skip((page - 1) * pageSize)
      .take(pageSize)
      .getManyAndCount();

    const deptMap = await this.buildDeptMap(items);
    const roleMap = await this.buildRoleMap(items);
    const postMap = await this.buildPostMap(items);

    return {
      items: items.map((item) =>
        this.toListItem(item, deptMap, roleMap, postMap),
      ),
      total,
    };
  }

  /**
   * 查询用户下拉选项，供部门负责人选择器使用。
   *
   * 只返回当前操作人可见范围内的用户，以及可见部门的现任负责人
   * （负责人可能来自上级部门，需保证编辑时能正常回显）。
   *
   * @param keyword 姓名或账号关键词
   * @param operator 当前登录用户
   */
  async options(keyword: string | undefined, operator: AuthUser) {
    const kw = String(keyword ?? '').trim();
    const qb = this.repo
      .createQueryBuilder('user')
      .orderBy('user.status', 'DESC')
      .addOrderBy('user.name', 'ASC')
      .take(200);
    if (kw) {
      qb.andWhere('(user.name ILIKE :kw OR user.username ILIKE :kw)', {
        kw: `%${kw}%`,
      });
    }
    const scope = await this.dataScope.resolve(operator);
    if (!scope.all) {
      const conds: string[] = [];
      const params: Record<string, unknown> = { scopeUserId: scope.userId };
      if (scope.selfOnly) conds.push('user.id = :scopeUserId');
      if (scope.deptIds.length > 0) {
        params.scopeDeptIds = scope.deptIds;
        conds.push(
          'user.dept_id IN (:...scopeDeptIds)',
          `user.id IN (SELECT d.leader_id FROM sys_dept d WHERE d.leader_id IS NOT NULL AND d.id IN (:...scopeDeptIds))`,
        );
      }
      if (conds.length === 0) return [];
      qb.andWhere(`(${conds.join(' OR ')})`, params);
    }
    const items = await qb.getMany();
    const deptMap = await this.buildDeptMap(items);
    return items.map((item) => ({
      id: item.id,
      name: item.name,
      username: item.username,
      deptId: item.deptId,
      deptName: item.deptId ? (deptMap.get(item.deptId) ?? null) : null,
      disabled: item.status !== 1,
    }));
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
   * 生成导入失败明细 XLSX（base64），供前端直接下载。
   *
   * @param errors 失败行
   */
  private buildImportFailureReport(
    errors: Array<{
      data: Record<string, string>;
      message: string;
      row: number;
      username?: string;
    }>,
  ) {
    const header = [
      '行号',
      '登录账号',
      '姓名',
      '部门名称',
      '角色编码',
      '状态',
      '错误原因',
    ];
    const data = errors.map((item) => [
      item.row,
      item.username ?? item.data['登录账号'] ?? '',
      item.data['姓名'] ?? '',
      item.data['部门名称'] ?? '',
      item.data['角色编码'] ?? '',
      item.data['状态'] ?? '',
      item.message,
    ]);
    const sheet = XLSX.utils.aoa_to_sheet([header, ...data]);
    sheet['!cols'] = [
      { wch: 8 },
      { wch: 18 },
      { wch: 12 },
      { wch: 16 },
      { wch: 14 },
      { wch: 10 },
      { wch: 48 },
    ];
    const book = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(book, sheet, '导入失败明细');
    return XLSX.write(book, { bookType: 'xlsx', type: 'base64' }) as string;
  }

  /**
   * 查询一批用户分别担任哪些部门的负责人。
   *
   * @param userIds 用户 ID 列表
   */
  private async buildLeaderDeptMap(userIds: string[]) {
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
   * 构造用户岗位名称映射，缺失的岗位原样返回 ID。
   *
   * @param users 当前页用户
   */
  private async buildPostMap(users: UserEntity[]) {
    const ids = [...new Set(users.flatMap((user) => user.postIds ?? []))];
    const map = new Map<string, string>();
    if (ids.length === 0) return map;
    const posts = await this.postRepo.find({ where: { id: In(ids) } });
    for (const post of posts) {
      map.set(post.id, post.name);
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
   * 把 XLSX/CSV 单元格安全转成字符串，避免对象被拼成 [object Object]。
   *
   * @param value 单元格原始值
   */
  private cellText(value: unknown): string {
    if (value === null || value === undefined) return '';
    if (typeof value === 'string') return value;
    if (
      typeof value === 'number' ||
      typeof value === 'boolean' ||
      typeof value === 'bigint'
    ) {
      return String(value);
    }
    if (value instanceof Date) return value.toISOString();
    return JSON.stringify(value);
  }

  /**
   * 构造带数据权限与筛选条件的用户查询。
   *
   * @param query 查询参数
   * @param operator 当前登录用户
   * @returns 查询构造器；无数据权限时返回 null
   */
  private async createListQuery(
    query: UserListQuery,
    operator: AuthUser,
  ): Promise<null | ReturnType<Repository<UserEntity>['createQueryBuilder']>> {
    const qb = this.repo.createQueryBuilder('user');
    const scope = await this.dataScope.resolve(operator);
    if (!this.dataScope.applyUserQuery(qb, 'user', scope)) {
      return null;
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
    if (deptId) {
      const includeChild =
        query.includeChildDept === undefined ||
        firstBool(query.includeChildDept);
      if (includeChild) {
        const deptIds = await this.expandDeptIds(deptId);
        qb.andWhere('user.dept_id IN (:...deptIds)', { deptIds });
      } else {
        qb.andWhere('user.dept_id = :deptId', { deptId });
      }
    }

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
    return qb;
  }

  /**
   * CSV 单元格转义，避免逗号、引号和换行破坏列结构。
   *
   * @param value 原始值
   */
  private csvCell(value: unknown): string {
    const text = this.cellText(value);
    return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
  }

  /**
   * 提取业务异常中的可读原因。
   *
   * @param error 捕获到的异常
   */
  private errorMessage(error: unknown): string {
    if (error && typeof error === 'object') {
      const response = (error as { getResponse?: () => unknown }).getResponse;
      if (typeof response === 'function') {
        const body = response.call(error);
        if (typeof body === 'string') return body;
        if (body && typeof body === 'object' && 'message' in body) {
          const message = body.message;
          if (Array.isArray(message)) return message.join('；');
          if (typeof message === 'string') return message;
        }
      }
      if ('message' in error && typeof error.message === 'string') {
        return error.message;
      }
    }
    return '导入失败';
  }

  /**
   * 展开部门及其全部下级部门 ID。
   *
   * 部门数量有限，直接在内存里构建父子映射并广度遍历，
   * 避免为一次筛选引入递归 SQL。
   *
   * @param rootId 根部门 ID
   */
  private async expandDeptIds(rootId: string): Promise<string[]> {
    const rows = await this.deptRepo.find({
      select: { id: true, pid: true },
    });
    const children = new Map<string, string[]>();
    for (const row of rows) {
      if (!row.pid) continue;
      const list = children.get(row.pid) ?? [];
      list.push(row.id);
      children.set(row.pid, list);
    }
    const result: string[] = [];
    const queue = [rootId];
    const seen = new Set<string>();
    while (queue.length > 0) {
      const id = queue.shift();
      if (!id) break;
      if (seen.has(id)) continue;
      seen.add(id);
      result.push(id);
      queue.push(...(children.get(id) ?? []));
    }
    return result;
  }

  /**
   * 校验并逐行创建用户。
   *
   * 失败行会带原始数据，前端可据此生成失败明细文件。
   *
   * @param rows 二维表格数据，第一行为表头
   * @param operator 当前登录用户
   */
  private async importRows(rows: string[][], operator: AuthUser) {
    if (rows.length === 0) {
      throw new BadRequestException('文件为空，请使用导入模板填写');
    }
    const header = rows[0].map((cell) => cell.trim());
    const expected = [
      '登录账号',
      '姓名',
      '初始密码',
      '部门名称',
      '角色编码',
      '性别',
      '状态',
      '备注',
    ];
    const missing = expected.filter((name) => !header.includes(name));
    if (missing.length > 0) {
      throw new BadRequestException(
        `模板表头不正确，缺少：${missing.join('、')}；请下载最新模板`,
      );
    }
    // 「岗位」是可选列：旧模板没有该列时保持原有行为
    const hasPostColumn = header.includes('岗位');
    const fields = hasPostColumn ? [...expected, '岗位'] : expected;
    if (rows.length > 201) {
      throw new BadRequestException('单次最多导入 200 条用户');
    }

    const columns = new Map(header.map((name, index) => [name, index]));
    const depts = await this.deptRepo.find({
      select: { id: true, name: true },
    });
    const deptByName = new Map(depts.map((dept) => [dept.name.trim(), dept]));
    const roles = await this.roleRepo.find();
    const roleByCode = new Map(roles.map((role) => [role.code, role]));
    const posts = await this.postRepo.find();
    const postByCode = new Map(posts.map((post) => [post.code, post]));
    const postByName = new Map(posts.map((post) => [post.name.trim(), post]));

    const errors: Array<{
      data: Record<string, string>;
      message: string;
      row: number;
      username?: string;
    }> = [];
    let success = 0;
    const bodyRows = rows.slice(1);
    for (const [index, row] of bodyRows.entries()) {
      const rowNumber = index + 2;
      const value = (name: string) => {
        const col = columns.get(name);
        return col === undefined ? '' : String(row[col] ?? '').trim();
      };
      const raw = Object.fromEntries(fields.map((name) => [name, value(name)]));
      const username = raw['登录账号'];
      const name = raw['姓名'];
      const password = raw['初始密码'];
      const deptName = raw['部门名称'];
      const roleText = raw['角色编码'];
      const genderText = raw['性别'];
      const statusText = raw['状态'];
      const remark = raw['备注'];

      try {
        if (!username) throw new BadRequestException('登录账号不能为空');
        if (!name) throw new BadRequestException('姓名不能为空');
        if (!password) throw new BadRequestException('初始密码不能为空');
        if (!PASSWORD_PATTERN.test(password)) {
          throw new BadRequestException(PASSWORD_POLICY_MESSAGE);
        }
        if (username.length > 64) {
          throw new BadRequestException('登录账号不能超过 64 个字符');
        }
        if (name.length > 64) {
          throw new BadRequestException('姓名不能超过 64 个字符');
        }

        let deptId: null | string = null;
        if (deptName) {
          const dept = deptByName.get(deptName);
          if (!dept) {
            throw new BadRequestException(`部门不存在：${deptName}`);
          }
          deptId = dept.id;
        }

        const roleCodes = roleText
          ? [...new Set(roleText.split(/[,，、;；\s]+/).filter(Boolean))]
          : ['user'];
        for (const code of roleCodes) {
          const role = roleByCode.get(code);
          if (!role) throw new BadRequestException(`角色不存在：${code}`);
          if (Number(role.status) !== 1) {
            throw new BadRequestException(`角色已禁用：${code}`);
          }
        }

        const genderMap: Record<string, 0 | 1 | 2> = {
          '': 0,
          '0': 0,
          '1': 1,
          '2': 2,
          男: 1,
          女: 2,
          未知: 0,
        };
        if (!(genderText in genderMap)) {
          throw new BadRequestException('性别只能是 男/女/未知 或 1/2/0');
        }
        const statusMap: Record<string, 0 | 1> = {
          '': 1,
          '0': 0,
          '1': 1,
          启用: 1,
          正常: 1,
          禁用: 0,
          停用: 0,
        };
        if (!(statusText in statusMap)) {
          throw new BadRequestException('状态只能是 启用/禁用 或 1/0');
        }

        let postIds: string[] = [];
        if (hasPostColumn) {
          const postText = raw['岗位'];
          if (postText) {
            const tokens = [
              ...new Set(postText.split(/[,，、;；\s]+/).filter(Boolean)),
            ];
            postIds = tokens.map((token) => {
              const post = postByCode.get(token) ?? postByName.get(token);
              if (!post) {
                throw new BadRequestException(
                  `岗位不存在：${token}（请填岗位编码或名称）`,
                );
              }
              if (Number(post.status) !== 1) {
                throw new BadRequestException(`岗位已停用：${token}`);
              }
              return post.id;
            });
          }
        }

        const dto: CreateUserDto = {
          username,
          name,
          password,
          deptId,
          roles: roleCodes,
          postIds,
          gender: genderMap[genderText],
          status: statusMap[statusText],
          remark: remark || null,
        };
        await this.create(dto, operator);
        success += 1;
      } catch (error) {
        errors.push({
          row: rowNumber,
          username: username || undefined,
          message: this.errorMessage(error),
          data: raw,
        });
      }
    }

    return {
      total: bodyRows.length,
      success,
      failed: errors.length,
      errors,
      failedReport:
        errors.length > 0 ? this.buildImportFailureReport(errors) : undefined,
    };
  }

  /**
   * 校验并归一化用户岗位：必须存在且启用，重复 ID 自动去重。
   *
   * @param postIds 待分配的岗位 ID
   */
  private async resolvePostIds(postIds?: string[]) {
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
    postMap?: Map<string, string>,
  ) {
    const roleCodes = user.roles ?? [];
    const postIds = user.postIds ?? [];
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
      postIds,
      postNames: postIds.map((id) => postMap?.get(id) ?? id),
      homePath: user.homePath,
      mustChangePassword: user.mustChangePassword,
      createTime: user.createTime,
    };
  }
}
