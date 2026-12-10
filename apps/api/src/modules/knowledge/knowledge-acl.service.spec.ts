import { buildKnowledgeAclClause } from './knowledge-acl.service';

const baseScope = {
  all: false,
  deptIds: [] as string[],
  selfOnly: false,
  userId: 'user-1',
};

describe('buildKnowledgeAclClause', () => {
  it('全部数据范围直接放行', () => {
    const clause = buildKnowledgeAclClause({ ...baseScope, all: true }, [
      'admin',
    ]);
    expect(clause).toEqual({ params: [], sql: 'TRUE' });
  });

  it('仅本人只按 created_by 过滤', () => {
    const clause = buildKnowledgeAclClause({ ...baseScope, selfOnly: true }, [
      'user',
    ]);
    expect(clause.sql).toBe('d.created_by = $1');
    expect(clause.params).toEqual([['user-1']]);
  });

  it('部门与角色命中走 acl_scope，同时保留归属部门', () => {
    const clause = buildKnowledgeAclClause(
      { ...baseScope, deptIds: ['dept-a', 'dept-a'] },
      ['analyst'],
      3,
    );
    expect(clause.sql).toContain(`d.acl_scope = 'all'`);
    expect(clause.sql).toContain('d.owner_dept_id = ANY($3::varchar[])');
    expect(clause.sql).toContain('acl_token = ANY($4::text[])');
    expect(clause.params).toEqual([
      ['dept-a'],
      ['role:analyst', 'dept:dept-a'],
    ]);
  });

  it('没有角色和部门时直接拒绝，不取回后再过滤', () => {
    const clause = buildKnowledgeAclClause(baseScope, []);
    expect(clause).toEqual({ params: [], sql: 'FALSE' });
  });
});
