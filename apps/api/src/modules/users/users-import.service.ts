import type { AuthUser } from '../../common/current-user.decorator';

import { BadRequestException, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import * as XLSX from 'xlsx';

import {
  PASSWORD_PATTERN,
  PASSWORD_POLICY_MESSAGE,
} from '../../common/password-policy';
import { parseCsvAsync, readCsvRows } from '../csv/csv-engine';
import { DeptEntity } from '../depts/entities/dept.entity';
import { PostEntity } from '../posts/entities/post.entity';
import { RoleEntity } from '../roles/entities/role.entity';
import { CreateUserDto } from './dto/create-user.dto';
import { errorMessage } from './users-error';
import { UsersService } from './users.service';

/** 导入模板表头；「岗位」是后续新增的可选列 */
const TEMPLATE_HEADER = [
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

/** 模板示例行 */
const TEMPLATE_SAMPLE = [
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

/**
 * 用户导入服务：CSV / XLSX 解析、逐行校验与失败明细。
 *
 * 每行复用 `UsersService.create`，保证部门数据权限、角色校验与密码强度
 * 和手工创建完全一致；允许部分成功。
 */
@Injectable()
export class UsersImportService {
  constructor(
    @InjectRepository(DeptEntity)
    private readonly deptRepo: Repository<DeptEntity>,
    @InjectRepository(RoleEntity)
    private readonly roleRepo: Repository<RoleEntity>,
    @InjectRepository(PostEntity)
    private readonly postRepo: Repository<PostEntity>,
    private readonly users: UsersService,
  ) {}

  /**
   * 批量导入用户。
   *
   * 逐行校验并复用单条创建逻辑，允许部分成功，失败行返回行号和原因。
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
    return `\uFEFF${[TEMPLATE_HEADER.join(','), TEMPLATE_SAMPLE.map((v) => this.csvCell(v)).join(',')].join('\r\n')}\r\n`;
  }

  /** 生成 XLSX 导入模板。 */
  importTemplateXlsx() {
    const sheet = XLSX.utils.aoa_to_sheet([TEMPLATE_HEADER, TEMPLATE_SAMPLE]);
    sheet['!cols'] = TEMPLATE_HEADER.map(() => ({ wch: 16 }));
    const book = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(book, sheet, '用户导入');
    return XLSX.write(book, { bookType: 'xlsx', type: 'buffer' }) as Buffer;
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
   * CSV 单元格转义，避免逗号、引号和换行破坏列结构。
   *
   * @param value 原始值
   */
  private csvCell(value: unknown): string {
    const text = this.cellText(value);
    return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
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
        await this.users.create(dto, operator);
        success += 1;
      } catch (error) {
        errors.push({
          row: rowNumber,
          username: username || undefined,
          message: errorMessage(error),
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
}
