import type { VxeTableGridColumns } from '#/adapter/vxe-table';
import type { SystemCacheApi } from '#/api';

import { $t } from '#/locales';

/** 分组键到展示名称 */
export function cacheGroupLabel(key: string) {
  const labels: Record<string, string> = {
    config: $t('system.cache.group.config'),
    dict: $t('system.cache.group.dict'),
    loginFail: $t('system.cache.group.loginFail'),
    menu: $t('system.cache.group.menu'),
    session: $t('system.cache.group.session'),
  };
  return labels[key] ?? key;
}

/**
 * 列表列配置
 */
export function useCacheColumns(): VxeTableGridColumns<SystemCacheApi.CacheGroup> {
  return [
    {
      field: 'key',
      slots: { default: 'group' },
      title: $t('system.cache.groupName'),
      width: 150,
    },
    {
      field: 'prefix',
      minWidth: 260,
      title: $t('system.cache.prefix'),
    },
    {
      field: 'count',
      title: $t('system.cache.count'),
      width: 110,
    },
    {
      field: 'clearable',
      slots: { default: 'clearable' },
      title: $t('system.cache.clearable'),
      width: 120,
    },
    {
      field: 'samples',
      minWidth: 300,
      slots: { default: 'samples' },
      title: $t('system.cache.samples'),
    },
    {
      align: 'center',
      field: 'operation',
      fixed: 'right',
      slots: { default: 'action' },
      title: $t('system.cache.operation'),
      width: 120,
    },
  ];
}
