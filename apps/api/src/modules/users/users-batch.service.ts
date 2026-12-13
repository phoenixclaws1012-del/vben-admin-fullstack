import type { AuthUser } from '../../common/current-user.decorator';

import { BadRequestException, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';

import { DataScopeService } from '../data-scope/data-scope.service';
import { DeptEntity } from '../depts/entities/dept.entity';
import { UserEntity } from './entities/user.entity';
import { errorMessage } from './users-error';
import { UsersService } from './users.service';

/**
 * 用户批量操作：删除、调部门、设岗位、改状态。
 *
 * 统一按行校验数据范围并允许部分成功，失败明细直接返回给前端。
 */
@Injectable()
export class UsersBatchService {
  constructor(
    @InjectRepository(UserEntity)
    private readonly repo: Repository<UserEntity>,
    @InjectRepository(DeptEntity)
    private readonly deptRepo: Repository<DeptEntity>,
    private readonly dataScope: DataScopeService,
    private readonly users: UsersService,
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
    const ledMap = await this.users.leaderDeptMap(unique);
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
        errors.push({ id, message: errorMessage(error) });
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
        errors.push({ id, message: errorMessage(error) });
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
    const targetPosts = await this.users.resolvePostIds(postIds ?? []);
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
        errors.push({ id, message: errorMessage(error) });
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
        errors.push({ id, message: errorMessage(error) });
      }
    }
    return { total: unique.length, success, failed: errors.length, errors };
  }
}
