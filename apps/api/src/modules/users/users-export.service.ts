import type { AuthUser } from '../../common/current-user.decorator';
import type { CsvCell } from '../csv/csv-core';
import type { UserListQueryDto } from './dto/user-list-query.dto';

import { Injectable } from '@nestjs/common';

import { formatDateTime } from '../../common/date.util';
import { serializeCsvAsync } from '../csv/csv-engine';
import { UsersQueryService } from './users-query.service';

/** 单次导出的最大行数 */
const EXPORT_MAX_ROWS = 5000;

/**
 * 用户导出服务：按当前筛选条件生成 CSV。
 *
 * 数据权限与列表一致，分批查询并逐批回填名称，避免整表进内存。
 */
@Injectable()
export class UsersExportService {
  constructor(private readonly query: UsersQueryService) {}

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
    query: UserListQueryDto,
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
    const qb = await this.query.createListQuery(query, operator);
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
      const records = await this.query.decorate(items);
      const rows = records.map((record) => [
        record.id,
        record.username,
        record.name,
        genderText[record.gender] ?? '',
        statusText[record.status] ?? '',
        record.deptName ?? '',
        (record.roleNames ?? []).join('、'),
        (record.postNames ?? []).join('、'),
        record.remark ?? '',
        formatDateTime(record.createTime),
      ]);
      yield first ? [header, ...rows] : rows;
      first = false;
      offset += items.length;
      if (items.length < take) break;
    }
    if (first) yield [header];
  }

  /**
   * 按当前筛选条件导出用户 CSV。
   *
   * 最多导出 5000 条，避免一次性占用过多内存；数据权限与列表一致。
   *
   * @param query 查询参数
   * @param operator 当前登录用户
   */
  async exportCsv(query: UserListQueryDto, operator: AuthUser) {
    const rows: CsvCell[][] = [];
    for await (const batch of this.exportBatches(query, operator)) {
      rows.push(...batch);
    }
    return serializeCsvAsync(rows);
  }
}
