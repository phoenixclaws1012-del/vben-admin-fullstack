import type { ResolvedDataScope } from '../../data-scope/data-scope.service';

import { policyFor, policyTables } from './metric-scope-policy';
import {
  buildScopeFragment,
  buildUserJoin,
  resolveDeptColumn,
  resolveDimensionColumn,
} from './metric-scope-sql';
import { assertSafeTable } from './metric-sql.guard';

const selfScope: ResolvedDataScope = {
  all: false,
  deptIds: [],
  selfOnly: true,
  userId: 'u1',
};

const deptScope: ResolvedDataScope = {
  all: false,
  deptIds: ['d1', 'd2'],
  selfOnly: false,
  userId: 'u1',
};

const allScope: ResolvedDataScope = {
  all: true,
  deptIds: [],
  selfOnly: false,
  userId: 'u1',
};

describe('表级数据范围策略', () => {
  it('未登记的表拒绝取数，不兜底成不过滤', () => {
    expect(() => policyFor('orders')).toThrow(/未登记数据范围策略/);
  });

  it('已登记策略的表都在取数白名单内，两边不漂移', () => {
    for (const table of policyTables()) {
      expect(() => assertSafeTable(table)).not.toThrow();
    }
  });

  it('用户表自带归属列，日志与任务表需要关联用户表', () => {
    expect(policyFor('sys_user').kind).toBe('owned');
    expect(policyFor('sys_login_log').kind).toBe('joined');
    expect(policyFor('sys_log').kind).toBe('joined');
    expect(policyFor('sys_transfer_task').kind).toBe('joined');
  });

  it('所有登记表都带披露阈值 5', () => {
    for (const table of policyTables()) {
      expect(policyFor(table).minCellSize).toBe(5);
    }
  });
});

describe('范围条件拼装', () => {
  it('全部数据不追加条件', () => {
    expect(buildScopeFragment(policyFor('sys_user'), allScope, 1)).toEqual({
      params: [],
      sql: 'TRUE',
    });
  });

  it('只有本人时按主键过滤', () => {
    const fragment = buildScopeFragment(
      policyFor('sys_login_log'),
      selfScope,
      4,
    );
    expect(fragment.sql).toBe('u."id" = $4::uuid');
    expect(fragment.params).toEqual(['u1']);
  });

  it('按部门时拼数组参数', () => {
    const fragment = buildScopeFragment(policyFor('sys_user'), deptScope, 4);
    expect(fragment.sql).toBe('t."dept_id" = ANY($4::text[])');
    expect(fragment.params).toEqual([['d1', 'd2']]);
  });

  it('没有任何部门权限时拼 FALSE，而不是漏掉条件', () => {
    const fragment = buildScopeFragment(
      policyFor('sys_log'),
      { all: false, deptIds: [], selfOnly: false, userId: 'u1' },
      4,
    );
    expect(fragment.sql).toBe('FALSE');
  });

  it('每张表在本人 / 部门范围下都生成非空条件，不存在漏过滤', () => {
    for (const table of policyTables()) {
      const policy = policyFor(table);
      for (const scope of [selfScope, deptScope]) {
        const fragment = buildScopeFragment(policy, scope, 4);
        expect(fragment.sql.length).toBeGreaterThan(0);
        expect(fragment.sql).not.toBe('TRUE');
      }
    }
  });
});

describe('用户表关联', () => {
  it('自带归属列的表不关联', () => {
    expect(buildUserJoin(policyFor('sys_user'))).toBe('');
  });

  it('日志表按不可变主键 LEFT JOIN，不用用户名', () => {
    const join = buildUserJoin(policyFor('sys_log'));
    expect(join).toContain('LEFT JOIN');
    expect(join).toContain('u."id" = t."user_id"');
    expect(join).not.toContain('username');
    expect(join).toContain('SELECT "id", "dept_id"');
  });

  it('文本主体列显式转换后比较', () => {
    expect(buildUserJoin(policyFor('sys_transfer_task'))).toContain(
      'u."id"::text = t."operator_id"',
    );
  });
});

describe('维度解析', () => {
  it('日志表部门维度落在关联用户行上', () => {
    expect(resolveDimensionColumn(policyFor('sys_login_log'), 'dept_id')).toBe(
      'u."dept_id"',
    );
    expect(resolveDeptColumn(policyFor('sys_login_log'))).toBe('u."dept_id"');
  });

  it('用户名维度取事件落库值，不取用户表当前值', () => {
    expect(resolveDimensionColumn(policyFor('sys_log'), 'username')).toBe(
      't."username"',
    );
  });

  it('未登记维度直接拒绝并列出可用维度', () => {
    expect(() => resolveDimensionColumn(policyFor('sys_user'), 'role')).toThrow(
      /仅支持 dept_id \/ username/,
    );
  });
});
