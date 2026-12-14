import type { VbenFormSchema } from '#/adapter/form';
import type { VxeTableGridColumns } from '#/adapter/vxe-table';
import type { SystemOnlineApi } from '#/api';

import { getDeptList } from '#/api/system/dept';
import { $t } from '#/locales';

/**
 * 列表搜索表单
 */
export function useOnlineGridFormSchema(): VbenFormSchema[] {
  return [
    {
      component: 'Input',
      fieldName: 'username',
      label: $t('system.online.username'),
    },
    {
      component: 'ApiTreeSelect',
      componentProps: {
        allowClear: true,
        api: getDeptList,
        class: 'w-full',
        childrenField: 'children',
        labelField: 'name',
        valueField: 'id',
      },
      fieldName: 'deptId',
      label: $t('system.online.dept'),
    },
    {
      component: 'Input',
      fieldName: 'ip',
      label: $t('system.online.ip'),
    },
  ];
}

/**
 * 列表列配置
 */
export function useOnlineColumns(): VxeTableGridColumns<SystemOnlineApi.OnlineSession> {
  return [
    {
      field: 'username',
      minWidth: 110,
      title: $t('system.online.username'),
    },
    {
      field: 'name',
      minWidth: 100,
      title: $t('system.online.name'),
    },
    {
      field: 'deptName',
      minWidth: 120,
      title: $t('system.online.dept'),
    },
    {
      field: 'ip',
      minWidth: 120,
      title: $t('system.online.ip'),
    },
    {
      field: 'browser',
      minWidth: 100,
      title: $t('system.online.browser'),
    },
    {
      field: 'os',
      minWidth: 100,
      title: $t('system.online.os'),
    },
    {
      field: 'loginTime',
      minWidth: 160,
      title: $t('system.online.loginTime'),
    },
    {
      field: 'lastActiveAt',
      minWidth: 160,
      title: $t('system.online.lastActiveAt'),
    },
    {
      align: 'center',
      field: 'operation',
      fixed: 'right',
      showOverflow: false,
      slots: { default: 'action' },
      title: $t('system.online.operation'),
      width: 165,
    },
  ];
}
