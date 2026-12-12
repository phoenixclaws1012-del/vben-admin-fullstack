import type {
  MyNoticeListResult,
  NoticeItem,
  NoticeListResult,
  NoticeStatus,
} from '@vben/contracts';

import type { AuthUser } from '../../common/current-user.decorator';

import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { ILike, In, Repository } from 'typeorm';

import { formatDateTime } from '../../common/date.util';
import { firstInt, firstString } from '../../common/query.util';
import {
  richTextHasContent,
  sanitizeRichText,
} from '../../common/rich-text.util';
import { DeptEntity } from '../depts/entities/dept.entity';
import { FilesService } from '../files/files.service';
import { CreateNoticeDto } from './dto/create-notice.dto';
import { MyNoticeListQueryDto } from './dto/my-notice-list-query.dto';
import { NoticeListQueryDto } from './dto/notice-list-query.dto';
import { UpdateNoticeDto } from './dto/update-notice.dto';
import { NoticeReadEntity } from './entities/notice-read.entity';
import { NoticeEntity } from './entities/notice.entity';

/** 管理列表最多返回的条数上限 */
const MAX_PAGE_SIZE = 200;

/** 站内信一次读取的最大通知数，避免公开范围过大时全表扫描 */
const MAX_VISIBLE_NOTICES = 500;

/**
 * 判断通知是否对指定部门可见。
 *
 * - 未指定接收部门：全员可见；
 * - 指定部门但不含下级：仅该部门；
 * - 含下级：该部门及其所有后代部门。
 *
 * @param notice 通知（只用到 deptId / includeChild）
 * @param deptId 用户部门
 * @param parentById 部门 ID → 上级部门 ID
 */
export function isNoticeVisible(
  notice: Pick<NoticeEntity, 'deptId' | 'includeChild'>,
  deptId: null | string | undefined,
  parentById: Map<string, null | string>,
): boolean {
  if (!notice.deptId) return true;
  if (!deptId) return false;
  if (!notice.includeChild) return notice.deptId === deptId;
  let current: null | string | undefined = deptId;
  const visited = new Set<string>();
  while (current && !visited.has(current)) {
    if (current === notice.deptId) return true;
    visited.add(current);
    current = parentById.get(current) ?? null;
  }
  return false;
}

/**
 * 通知公告服务。
 *
 * 管理端维护通知并发布/撤回；站内信按发布状态与部门范围过滤，
 * 已读记录单独落在 `sys_notice_read`，重复标记已读幂等。
 */
@Injectable()
export class NoticeService {
  constructor(
    @InjectRepository(NoticeEntity)
    private readonly notices: Repository<NoticeEntity>,
    @InjectRepository(NoticeReadEntity)
    private readonly reads: Repository<NoticeReadEntity>,
    @InjectRepository(DeptEntity)
    private readonly depts: Repository<DeptEntity>,
    private readonly files: FilesService,
  ) {}

  /**
   * 创建通知，默认草稿。
   *
   * @param dto 创建入参
   */
  async create(dto: CreateNoticeDto) {
    const content = normalizeContent(dto.content);
    const entity = this.notices.create({
      content,
      deptId: normalizeDeptId(dto.deptId),
      includeChild: dto.includeChild ?? false,
      remark: dto.remark ?? null,
      status: 0,
      title: dto.title.trim(),
      type: dto.type ?? 1,
    });
    const saved = await this.notices.save(entity);
    // 正文图片登记在 sys_file，发布前先加引用，避免被临时文件清理误删
    await this.files.syncContentReferences('', content);
    return { id: saved.id };
  }

  /**
   * 分页查询管理列表。
   *
   * @param query 查询条件
   */
  async list(query: NoticeListQueryDto): Promise<NoticeListResult> {
    const page = Math.max(1, firstInt(query?.page, 1));
    const pageSize = Math.min(
      MAX_PAGE_SIZE,
      Math.max(1, firstInt(query?.pageSize, 20)),
    );
    const title = firstString(query?.title);
    const where: Record<string, any> = {};
    if (title) where.title = ILike(`%${title}%`);
    if (query?.type !== undefined) where.type = Number(query.type);
    if (query?.status !== undefined) where.status = Number(query.status);

    const [rows, total] = await this.notices.findAndCount({
      order: { createTime: 'DESC' },
      skip: (page - 1) * pageSize,
      take: pageSize,
      where,
    });
    const deptNames = await this.deptNames(rows.map((row) => row.deptId));
    const readCounts = await this.readCounts(rows.map((row) => row.id));

    return {
      items: rows.map((row) =>
        this.toItem(row, deptNames, readCounts.get(row.id) ?? 0),
      ),
      total,
    };
  }

  /**
   * 全部标记已读。
   *
   * @param user 当前用户
   */
  async markAllRead(user: AuthUser) {
    const visible = await this.visibleNotices(user);
    const readMap = await this.readMap(
      user.id,
      visible.map((item) => item.id),
    );
    const pending = visible.filter((item) => !readMap.has(item.id));
    if (pending.length > 0) {
      await this.reads
        .createQueryBuilder()
        .insert()
        .into(NoticeReadEntity)
        .values(
          pending.map((item) => ({
            noticeId: item.id,
            userId: user.id,
          })),
        )
        .orIgnore()
        .execute();
    }
    return { count: pending.length };
  }

  /**
   * 标记单条已读。
   *
   * @param id 通知 ID
   * @param user 当前用户
   */
  async markRead(id: string, user: AuthUser) {
    const notice = await this.getOrFail(id);
    const parentById = await this.parentMap();
    if (
      notice.status !== 1 ||
      !isNoticeVisible(notice, user.deptId, parentById)
    ) {
      throw new BadRequestException('通知不可见或未发布');
    }
    await this.insertRead(id, user.id);
    return { id };
  }

  /**
   * 我的站内信列表。
   *
   * @param user 当前用户
   * @param query 查询条件
   */
  async myList(
    user: AuthUser,
    query: MyNoticeListQueryDto,
  ): Promise<MyNoticeListResult> {
    const page = Math.max(1, firstInt(query?.page, 1));
    const pageSize = Math.min(100, Math.max(1, firstInt(query?.pageSize, 10)));
    const visible = await this.visibleNotices(user);
    const readMap = await this.readMap(
      user.id,
      visible.map((item) => item.id),
    );

    const rows = visible.map((notice) => {
      const readAt = readMap.get(notice.id);
      return { notice, readAt, isRead: Boolean(readAt) };
    });
    const unread = rows.filter((item) => !item.isRead).length;
    const filtered = query?.onlyUnread
      ? rows.filter((item) => !item.isRead)
      : rows;
    const paged = filtered.slice((page - 1) * pageSize, page * pageSize);

    return {
      items: paged.map(({ isRead, notice, readAt }) => ({
        content: notice.content,
        id: notice.id,
        isRead,
        publishedAt: notice.publishedAt
          ? formatDateTime(notice.publishedAt)
          : '',
        readAt: readAt ? formatDateTime(readAt) : null,
        title: notice.title,
        type: notice.type,
      })),
      total: filtered.length,
      unread,
    };
  }

  /**
   * 发布通知。
   *
   * @param id 通知 ID
   * @param user 当前操作人
   */
  async publish(id: string, user: AuthUser) {
    const notice = await this.getOrFail(id);
    if (notice.status === 1) throw new BadRequestException('通知已发布');
    notice.status = 1;
    notice.publishedAt = new Date();
    notice.publisherId = user.id;
    notice.publisherName = user.name || user.username;
    await this.notices.save(notice);
    return { id: notice.id, status: notice.status };
  }

  /**
   * 删除通知及其已读记录。
   *
   * @param id 通知 ID
   */
  async remove(id: string) {
    const notice = await this.getOrFail(id);
    await this.reads.delete({ noticeId: notice.id });
    await this.notices.delete({ id: notice.id });
    // 通知删除后释放正文图片引用，文件交给清理任务按保留期回收
    await this.files.syncContentReferences(notice.content, '');
    return { id: notice.id };
  }

  /**
   * 未读数量。
   *
   * @param user 当前用户
   */
  async unreadCount(user: AuthUser) {
    const visible = await this.visibleNotices(user);
    const readMap = await this.readMap(
      user.id,
      visible.map((item) => item.id),
    );
    const count = visible.filter((item) => !readMap.has(item.id)).length;
    return { count };
  }

  /**
   * 更新通知；已发布的通知必须先撤回。
   *
   * @param id 通知 ID
   * @param dto 更新入参
   */
  async update(id: string, dto: UpdateNoticeDto) {
    const notice = await this.getOrFail(id);
    if (notice.status === 1)
      throw new BadRequestException('已发布的通知不能修改，请先撤回');
    const beforeContent = notice.content;
    if (dto.title !== undefined) notice.title = dto.title.trim();
    if (dto.type !== undefined) notice.type = dto.type;
    if (dto.content !== undefined)
      notice.content = normalizeContent(dto.content);
    if (dto.includeChild !== undefined) notice.includeChild = dto.includeChild;
    if (dto.remark !== undefined) notice.remark = dto.remark;
    if (dto.deptId !== undefined) notice.deptId = normalizeDeptId(dto.deptId);
    await this.notices.save(notice);
    // 只对新增/移除的图片做增减，重复保存同一内容不会重复计数
    await this.files.syncContentReferences(beforeContent, notice.content);
    return { id: notice.id };
  }

  /**
   * 撤回已发布的通知。
   *
   * @param id 通知 ID
   */
  async withdraw(id: string) {
    const notice = await this.getOrFail(id);
    if (notice.status !== 1)
      throw new BadRequestException('只有已发布的通知可以撤回');
    notice.status = 2;
    await this.notices.save(notice);
    return { id: notice.id, status: notice.status };
  }

  /** 批量查询部门名称 */
  private async deptNames(deptIds: Array<null | string>) {
    const ids = [...new Set(deptIds.filter((id): id is string => Boolean(id)))];
    if (ids.length === 0) return new Map<string, string>();
    const rows = await this.depts.find({
      select: ['id', 'name'],
      where: { id: In(ids) },
    });
    return new Map(rows.map((row) => [row.id, row.name]));
  }

  /** 读取单条通知，不存在时 404 */
  private async getOrFail(id: string) {
    const notice = await this.notices.findOne({ where: { id } });
    if (!notice) throw new NotFoundException('通知不存在');
    return notice;
  }

  /** 插入已读记录，唯一索引保证幂等 */
  private async insertRead(noticeId: string, userId: string) {
    await this.reads
      .createQueryBuilder()
      .insert()
      .into(NoticeReadEntity)
      .values({ noticeId, userId })
      .orIgnore()
      .execute();
  }

  /** 部门 ID → 上级部门 ID */
  private async parentMap() {
    const rows = await this.depts.find({ select: ['id', 'pid'] });
    return new Map(rows.map((row) => [row.id, row.pid]));
  }

  /** 批量统计已读人数 */
  private async readCounts(noticeIds: string[]) {
    if (noticeIds.length === 0) return new Map<string, number>();
    const rows = await this.reads
      .createQueryBuilder('read')
      .select('read.noticeId', 'noticeId')
      .addSelect('COUNT(*)', 'count')
      .where('read.noticeId IN (:...noticeIds)', { noticeIds })
      .groupBy('read.noticeId')
      .getRawMany<{ count: string; noticeId: string }>();
    return new Map(rows.map((row) => [row.noticeId, Number(row.count)]));
  }

  /** 用户对一批通知的已读时间 */
  private async readMap(userId: string, noticeIds: string[]) {
    if (noticeIds.length === 0) return new Map<string, Date>();
    const rows = await this.reads.find({
      where: { noticeId: In(noticeIds), userId },
    });
    return new Map(rows.map((row) => [row.noticeId, row.readTime]));
  }

  /** 实体转管理列表视图 */
  private toItem(
    notice: NoticeEntity,
    deptNames: Map<string, string>,
    readCount: number,
  ): NoticeItem {
    return {
      content: notice.content,
      createTime: formatDateTime(notice.createTime),
      deptId: notice.deptId,
      deptName: notice.deptId ? (deptNames.get(notice.deptId) ?? '') : '',
      id: notice.id,
      includeChild: notice.includeChild,
      publishedAt: notice.publishedAt
        ? formatDateTime(notice.publishedAt)
        : null,
      publisherName: notice.publisherName,
      readCount,
      remark: notice.remark,
      status: notice.status,
      title: notice.title,
      type: notice.type,
      updateTime: formatDateTime(notice.updateTime),
    };
  }

  /** 当前用户可见的已发布通知，按发布时间倒序 */
  private async visibleNotices(user: AuthUser) {
    const rows = await this.notices.find({
      order: { publishedAt: 'DESC' },
      take: MAX_VISIBLE_NOTICES,
      where: { status: 1 as NoticeStatus },
    });
    const parentById = await this.parentMap();
    return rows.filter((row) => isNoticeVisible(row, user.deptId, parentById));
  }
}

/** 空字符串按「全员」处理 */
function normalizeDeptId(value: null | string | undefined) {
  const text = firstString(value);
  return text === '' ? null : text;
}

/**
 * 正文入库前清洗，避免富文本里的可执行内容被 `v-html` 渲染出来。
 *
 * @param value 原始 HTML
 */
function normalizeContent(value: string) {
  const content = sanitizeRichText(value);
  if (!richTextHasContent(content)) {
    throw new BadRequestException('正文不能为空');
  }
  return content;
}
