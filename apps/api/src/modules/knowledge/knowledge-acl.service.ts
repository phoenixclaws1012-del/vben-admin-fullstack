import type { AuthUser } from '../../common/current-user.decorator';
import type { ResolvedDataScope } from '../data-scope/data-scope.service';

import { Injectable } from '@nestjs/common';

import { DataScopeService } from '../data-scope/data-scope.service';

/** 可直接拼进检索 SQL 的 ACL 片段 */
export interface KnowledgeAclClause {
  /** 参数值，按 SQL 里的 $n 顺序 */
  params: (string | string[])[];
  /** 带括号的条件，使用 `d` 作为 kb_document 别名 */
  sql: string;
}

/**
 * 知识库 ACL。
 *
 * 复用系统已有的数据范围：`acl_scope` 的格式与 `permission_scope`
 * 一致，`owner_dept_id` 对齐 `sys_user.dept_id`。不引入 domain_key，
 * `knowledge_domains` 不参与检索。
 */
@Injectable()
export class KnowledgeAclService {
  constructor(private readonly dataScope: DataScopeService) {}

  /**
   * 按当前用户生成 ACL 条件。
   *
   * @param user 当前用户
   * @param startIndex 参数占位起始下标，默认 1
   */
  async buildClause(
    user: AuthUser,
    startIndex = 1,
  ): Promise<KnowledgeAclClause> {
    const scope = await this.dataScope.resolve(user);
    return buildKnowledgeAclClause(scope, user.roles ?? [], startIndex);
  }
}

/**
 * 纯函数版 ACL 构造，便于单测和检索 SQL 复用。
 *
 * 条件为：公开文档 OR 归属部门可见 OR acl_scope 里的角色/部门命中。
 *
 * @param scope 已解析的数据范围
 * @param roles 当前用户角色编码
 * @param startIndex 参数占位起始下标
 */
export function buildKnowledgeAclClause(
  scope: ResolvedDataScope,
  roles: string[],
  startIndex = 1,
): KnowledgeAclClause {
  if (scope.all) return { params: [], sql: 'TRUE' };

  if (scope.selfOnly) {
    return {
      params: [scope.userId],
      sql: `d.created_by = $${startIndex}`,
    };
  }

  const deptIds = [...new Set(scope.deptIds.filter(Boolean))];
  const tokens = [
    ...new Set([
      ...roles.filter(Boolean).map((role) => `role:${role}`),
      ...deptIds.map((deptId) => `dept:${deptId}`),
    ]),
  ];
  if (deptIds.length === 0 && tokens.length === 0) {
    return { params: [], sql: 'FALSE' };
  }

  const conditions = [`d.acl_scope = 'all'`];
  const params: (string | string[])[] = [];
  let index = startIndex;

  if (deptIds.length > 0) {
    params.push(deptIds);
    conditions.push(`d.owner_dept_id = ANY($${index}::varchar[])`);
    index += 1;
  }
  if (tokens.length > 0) {
    params.push(tokens);
    conditions.push(
      `EXISTS (
        SELECT 1
        FROM unnest(string_to_array(d.acl_scope, ',')) AS acl_token
        WHERE acl_token = ANY($${index}::text[])
      )`,
    );
  }

  return { params, sql: `(${conditions.join(' OR ')})` };
}
