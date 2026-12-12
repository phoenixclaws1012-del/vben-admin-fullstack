import type { MenuSeedNode } from './seed-data';

import { Injectable, Logger, OnApplicationBootstrap } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import * as bcrypt from 'bcryptjs';
import { Repository } from 'typeorm';

import { DeptEntity } from '../modules/depts/entities/dept.entity';
import { DictDataEntity } from '../modules/dict/entities/dict-data.entity';
import { DictTypeEntity } from '../modules/dict/entities/dict-type.entity';
import { JobEntity } from '../modules/job/entities/job.entity';
import { MenuEntity } from '../modules/menu/entities/menu.entity';
import { NoticeReadEntity } from '../modules/notice/entities/notice-read.entity';
import { NoticeEntity } from '../modules/notice/entities/notice.entity';
import { PostEntity } from '../modules/posts/entities/post.entity';
import { RoleEntity } from '../modules/roles/entities/role.entity';
import { TransferTaskEntity } from '../modules/transfer/entities/transfer-task.entity';
import { UserEntity } from '../modules/users/entities/user.entity';
import { RedisService } from '../redis/redis.service';
import {
  AGENT_ADMIN_MENU_IDS,
  DEMO_USER_SEED,
  DEPT_LEADER_SEED,
  DEPT_SEED,
  DICT_SEED,
  JOB_SEED,
  MENU_SEED,
  NOTICE_READ_SEED,
  NOTICE_SEED,
  POST_SEED,
  ROLE_SEED,
  TRANSFER_TASK_SEED,
  USER_SEED,
} from './seed-data';

/**
 * 把菜单种子树拍平成可直接入库的实体数组。
 *
 * @param nodes 菜单种子节点
 * @param result 累加结果
 */
function flattenMenus(nodes: MenuSeedNode[], result: MenuEntity[] = []) {
  for (const node of nodes) {
    const { children, ...rest } = node;
    result.push({
      ...rest,
      pid: node.pid ?? null,
      status: node.status ?? 1,
      sort: node.meta?.order ?? 0,
      meta: node.meta ?? {},
      path: node.path ?? null,
      component: node.component ?? null,
      redirect: node.redirect ?? null,
      authCode: node.authCode ?? null,
    } as MenuEntity);
    if (children?.length) {
      flattenMenus(children, result);
    }
  }
  return result;
}

/**
 * 启动种子服务。
 *
 * 应用启动时检查各表是否为空，仅在空库时写入演示数据，保证幂等。
 */
@Injectable()
export class SeedService implements OnApplicationBootstrap {
  private readonly logger = new Logger(SeedService.name);

  constructor(
    @InjectRepository(MenuEntity)
    private readonly menuRepo: Repository<MenuEntity>,
    @InjectRepository(UserEntity)
    private readonly userRepo: Repository<UserEntity>,
    @InjectRepository(RoleEntity)
    private readonly roleRepo: Repository<RoleEntity>,
    @InjectRepository(PostEntity)
    private readonly postRepo: Repository<PostEntity>,
    @InjectRepository(DeptEntity)
    private readonly deptRepo: Repository<DeptEntity>,
    @InjectRepository(DictTypeEntity)
    private readonly dictTypeRepo: Repository<DictTypeEntity>,
    @InjectRepository(DictDataEntity)
    private readonly dictDataRepo: Repository<DictDataEntity>,
    @InjectRepository(NoticeEntity)
    private readonly noticeRepo: Repository<NoticeEntity>,
    @InjectRepository(NoticeReadEntity)
    private readonly noticeReadRepo: Repository<NoticeReadEntity>,
    @InjectRepository(JobEntity)
    private readonly jobRepo: Repository<JobEntity>,
    @InjectRepository(TransferTaskEntity)
    private readonly transferRepo: Repository<TransferTaskEntity>,
    private readonly redis: RedisService,
  ) {}

  /** 应用启动后按顺序初始化菜单、部门、角色、用户和字典 */
  async onApplicationBootstrap() {
    await this.seedMenus();
    await this.alignAgentMenuLayout();
    await this.seedDepts();
    await this.seedRoles();
    await this.grantAdminAgentMenus();
    await this.seedPosts();
    await this.seedUsers();
    await this.bindDeptLeaders();
    await this.seedDicts();
    await this.seedNotices();
    await this.seedJobs();
    await this.seedTransfers();
    await this.redis.del('cache:menu:all');
    const version = await this.redis.get('dict:version');
    if (!version) {
      await this.redis.set('dict:version', '1');
    }
    this.logger.log('Seed check finished');
  }

  /**
   * 把 Agent 菜单固定到自己的顶级目录，不再挂在「系统管理」下。
   *
   * 老库的菜单是按 ID 增量补齐的，结构变更不会自动生效；
   * 这里只重写 Agent 的几个目录/入口节点，避免覆盖人工改过的其他菜单。
   */
  private async alignAgentMenuLayout() {
    const targetIds = new Set(['217', '218', '219', '21701']);
    const rows = flattenMenus(MENU_SEED).filter((item) =>
      targetIds.has(item.id),
    );
    for (const row of rows) {
      await this.menuRepo.update(row.id, {
        authCode: row.authCode ?? null,
        component: row.component ?? null,
        meta: row.meta,
        path: row.path ?? null,
        pid: row.pid ?? null,
        sort: row.sort,
        type: row.type,
      });
    }
  }

  /**
   * 回填部门负责人：用户 ID 是随机 UUID，只能等用户写入后按登录账号绑定。
   *
   * 只补空负责人，避免覆盖人工调整过的负责人。
   */
  private async bindDeptLeaders() {
    const depts = await this.deptRepo.find({
      select: ['id', 'leaderId'],
    });
    const pending = depts.filter((dept) => !dept.leaderId);
    if (pending.length === 0) return;

    const users = await this.userRepo.find({ select: ['id', 'username'] });
    const userIdByUsername = new Map(
      users.map((user) => [user.username, user.id]),
    );
    const updates = DEPT_LEADER_SEED.filter(([id]) =>
      pending.some((dept) => dept.id === id),
    )
      .map(([id, username]) => ({
        id,
        leaderId: userIdByUsername.get(username) ?? null,
        leader: null,
      }))
      .filter((item) => item.leaderId);
    if (updates.length === 0) return;

    await this.deptRepo.save(updates as DeptEntity[]);
    this.logger.log(`Bound ${updates.length} department leaders`);
  }

  /**
   * 给已存在的 admin 角色补 Agent 菜单。
   *
   * 角色只在表为空时写入，老库升级后不会自动带新菜单；
   * 这里只做并集、不删已有授权，和 Agent 菜单迁移保持一致。
   */
  private async grantAdminAgentMenus() {
    const admin = await this.roleRepo.findOne({ where: { code: 'admin' } });
    if (!admin) return;
    const current = new Set(admin.permissions);
    const missing = AGENT_ADMIN_MENU_IDS.filter((id) => !current.has(id));
    if (missing.length === 0) return;
    admin.permissions = [...current, ...missing];
    await this.roleRepo.save(admin);
    this.logger.log(`Granted ${missing.length} Agent menus to admin`);
  }

  /** 部门为空时写入部门种子 */
  private async seedDepts() {
    if ((await this.deptRepo.count()) > 0) return;
    await this.deptRepo.save(
      DEPT_SEED.map((item) => ({ ...item })) as DeptEntity[],
    );
    this.logger.log(`Seeded ${DEPT_SEED.length} departments`);
  }

  /** 字典为空时写入字典类型与字典数据 */
  private async seedDicts() {
    if ((await this.dictTypeRepo.count()) > 0) return;
    for (const dict of DICT_SEED) {
      const type = await this.dictTypeRepo.save({
        name: dict.name,
        code: dict.code,
        status: dict.status,
        remark: dict.remark,
      } as DictTypeEntity);
      await this.dictDataRepo.save(
        dict.data.map((item) => ({
          ...item,
          dictCode: type.code,
          remark: null,
        })) as DictDataEntity[],
      );
    }
    this.logger.log(`Seeded ${DICT_SEED.length} dict types`);
  }

  /** 定时任务为空时写入演示任务 */
  private async seedJobs() {
    if ((await this.jobRepo.count()) > 0) return;
    await this.jobRepo.save(JOB_SEED as unknown as JobEntity[]);
    this.logger.log(`Seeded ${JOB_SEED.length} jobs`);
  }

  /**
   * 写入缺失的菜单种子。
   *
   * 不能只用“表里是否已有菜单”来判断：日志菜单迁移会先插入 207，
   * 如果此时直接跳过，整套 Dashboard / 系统管理菜单都不会被初始化。
   */
  private async seedMenus() {
    const rows = flattenMenus(MENU_SEED);
    const existing = await this.menuRepo.find({ select: { id: true } });
    const existingIds = new Set(existing.map((item) => item.id));
    const missing = rows.filter((item) => !existingIds.has(item.id));
    if (missing.length === 0) return;
    await this.menuRepo.save(missing);
    this.logger.log(
      `Seeded ${missing.length} missing menus (${rows.length - missing.length} already exist)`,
    );
  }

  /** 通知公告为空时写入演示数据，并为 vben 补一条已读记录 */
  private async seedNotices() {
    if ((await this.noticeRepo.count()) > 0) return;
    await this.noticeRepo.save(NOTICE_SEED as unknown as NoticeEntity[]);
    const vben = await this.userRepo.findOne({ where: { username: 'vben' } });
    if (vben) {
      const reads = NOTICE_READ_SEED.map((item) => ({
        noticeId: item.noticeId,
        userId: vben.id,
      }));
      if (reads.length > 0) {
        await this.noticeReadRepo.save(reads as unknown as NoticeReadEntity[]);
      }
    }
    this.logger.log(`Seeded ${NOTICE_SEED.length} notices`);
  }

  /** 岗位为空时写入岗位种子（需先于用户写入） */
  private async seedPosts() {
    if ((await this.postRepo.count()) > 0) return;
    await this.postRepo.save(POST_SEED as unknown as PostEntity[]);
    this.logger.log(`Seeded ${POST_SEED.length} posts`);
  }

  /** 角色为空时写入角色种子 */
  private async seedRoles() {
    if ((await this.roleRepo.count()) > 0) return;
    await this.roleRepo.save(
      ROLE_SEED.map((item) => ({ ...item })) as unknown as RoleEntity[],
    );
    this.logger.log(`Seeded ${ROLE_SEED.length} roles`);
  }

  /** 导入导出任务为空时写入演示记录 */
  private async seedTransfers() {
    if ((await this.transferRepo.count()) > 0) return;
    await this.transferRepo.save(
      TRANSFER_TASK_SEED as unknown as TransferTaskEntity[],
    );
    this.logger.log(`Seeded ${TRANSFER_TASK_SEED.length} transfer tasks`);
  }

  /** 用户为空时写入用户种子，默认密码统一为 123456 */
  private async seedUsers() {
    if ((await this.userRepo.count()) > 0) return;
    const password = await bcrypt.hash('123456', 10);
    const rows = [...USER_SEED, ...DEMO_USER_SEED].map((item) => ({
      ...item,
      password,
    }));
    await this.userRepo.save(rows as UserEntity[]);
    this.logger.log(`Seeded ${rows.length} users (default password: 123456)`);
  }
}
