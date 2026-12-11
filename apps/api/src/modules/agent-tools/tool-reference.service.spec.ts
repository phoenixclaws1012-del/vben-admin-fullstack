import { NotFoundException } from '@nestjs/common';

import { ToolReferenceService } from './tool-reference.service';

describe('toolReferenceService', () => {
  let tools: { findOne: jest.Mock };
  let definitions: { createQueryBuilder: jest.Mock };
  let getMany: jest.Mock;
  let service: ToolReferenceService;

  beforeEach(() => {
    tools = { findOne: jest.fn() };
    getMany = jest.fn();
    const queryBuilder: {
      addOrderBy: jest.Mock;
      getMany: jest.Mock;
      orderBy: jest.Mock;
      where: jest.Mock;
    } = {
      addOrderBy: jest.fn(() => queryBuilder),
      getMany,
      orderBy: jest.fn(() => queryBuilder),
      where: jest.fn(() => queryBuilder),
    };
    definitions = { createQueryBuilder: jest.fn(() => queryBuilder) };
    service = new ToolReferenceService(tools as never, definitions as never);
  });

  it('按工具 key 反查引用它的定义逐版本明细', async () => {
    tools.findOne.mockResolvedValue({ id: 't1', key: 'search_metrics' });
    getMany.mockResolvedValue([
      {
        id: 'd2',
        key: 'statistics',
        name: '统计助手',
        status: 'draft',
        version: 1,
      },
      {
        id: 'd1',
        key: 'hr',
        name: '人事助手',
        status: 'published',
        version: 2,
      },
    ]);

    const references = await service.listByToolId('t1');

    expect(definitions.createQueryBuilder).toHaveBeenCalledWith('definition');
    expect(references).toEqual([
      {
        id: 'd2',
        key: 'statistics',
        name: '统计助手',
        status: 'draft',
        version: 1,
      },
      {
        id: 'd1',
        key: 'hr',
        name: '人事助手',
        status: 'published',
        version: 2,
      },
    ]);
  });

  it('工具不存在时抛 404，不查询定义', async () => {
    tools.findOne.mockResolvedValue(null);

    await expect(service.listByToolId('missing')).rejects.toBeInstanceOf(
      NotFoundException,
    );
    expect(definitions.createQueryBuilder).not.toHaveBeenCalled();
  });
});
