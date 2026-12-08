import type { DescriptionsItemType } from '@vben/common-ui';

import type { VbenFormSchema } from '#/adapter/form';
import type { OnActionClickFn, VxeTableGridColumns } from '#/adapter/vxe-table';
import type { SystemLogApi } from '#/api';

import { $t } from '#/locales';

const MODULES = [
  'user',
  'role',
  'menu',
  'dept',
  'dict',
  'config',
  'cache',
  'online',
  'log',
  'auth',
  'profile',
];
const ACTIONS = [
  'create',
  'update',
  'delete',
  'export',
  'clear',
  'forceLogout',
];

/** 模块下拉选项 */
function getModuleOptions() {
  return MODULES.map((value) => ({
    label: $t(`system.log.modules.${value}`),
    value,
  }));
}

/** 动作下拉选项 */
function getActionOptions() {
  return ACTIONS.map((value) => ({
    label: $t(`system.log.actions.${value}`),
    value,
  }));
}

/** 状态下拉选项 */
function getStatusOptions() {
  return [
    { label: $t('system.log.success'), value: '1' },
    { label: $t('system.log.fail'), value: '0' },
  ];
}

/**
 * 操作日志搜索表单
 */
export function useGridFormSchema(): VbenFormSchema[] {
  return [
    {
      component: 'Input',
      fieldName: 'username',
      label: $t('system.log.username'),
    },
    {
      component: 'Select',
      componentProps: {
        allowClear: true,
        options: getModuleOptions(),
      },
      fieldName: 'module',
      label: $t('system.log.module'),
    },
    {
      component: 'Select',
      componentProps: {
        allowClear: true,
        options: getActionOptions(),
      },
      fieldName: 'action',
      label: $t('system.log.action'),
    },
    {
      component: 'Select',
      componentProps: {
        allowClear: true,
        options: getStatusOptions(),
      },
      fieldName: 'status',
      label: $t('system.log.status'),
    },
    {
      component: 'RangePicker',
      componentProps: {
        class: 'w-full',
        showTime: true,
      },
      fieldName: 'createTime',
      label: $t('system.log.createTime'),
    },
  ];
}

/** 模块显示名称 */
export function getModuleLabel(module?: string) {
  return module ? $t(`system.log.modules.${module}`) : '';
}

/** 动作显示名称 */
export function getActionLabel(action?: string) {
  return action ? $t(`system.log.actions.${action}`) : '';
}

/** 格式化请求参数，供详情展示 */
export function formatParams(params?: null | Record<string, any>) {
  if (!params || Object.keys(params).length === 0) {
    return $t('system.log.emptyParams');
  }
  return JSON.stringify(params, null, 2);
}

/**
 * 操作日志表格列
 * @param onActionClick 操作列点击事件
 */
export function useColumns(
  onActionClick: OnActionClickFn<SystemLogApi.OperationLog>,
): VxeTableGridColumns<SystemLogApi.OperationLog> {
  return [
    {
      field: 'createTime',
      title: $t('system.log.createTime'),
      width: 180,
    },
    {
      field: 'username',
      title: $t('system.log.username'),
      width: 120,
    },
    {
      field: 'name',
      title: $t('system.log.name'),
      width: 110,
    },
    {
      field: 'module',
      slots: { default: 'module' },
      title: $t('system.log.module'),
      width: 110,
    },
    {
      field: 'action',
      slots: { default: 'action' },
      title: $t('system.log.action'),
      width: 90,
    },
    {
      field: 'method',
      title: $t('system.log.method'),
      width: 90,
    },
    {
      field: 'path',
      minWidth: 220,
      showOverflow: 'tooltip',
      title: $t('system.log.path'),
    },
    {
      field: 'status',
      slots: { default: 'status' },
      title: $t('system.log.status'),
      width: 90,
    },
    {
      field: 'httpStatus',
      title: $t('system.log.httpStatus'),
      width: 110,
    },
    {
      field: 'durationMs',
      slots: { default: 'duration' },
      title: $t('system.log.duration'),
      width: 100,
    },
    {
      field: 'ip',
      title: $t('system.log.ip'),
      width: 130,
    },
    {
      field: 'ipLocation',
      showOverflow: 'tooltip',
      title: $t('system.log.ipLocation'),
      width: 150,
    },
    {
      align: 'center',
      cellRender: {
        attrs: {
          nameField: 'username',
          nameTitle: $t('system.log.username'),
          onClick: onActionClick,
        },
        name: 'CellOperation',
        options: [{ code: 'detail', text: $t('common.detail') }],
      },
      field: 'operation',
      fixed: 'right',
      showOverflow: false,
      title: $t('system.log.operation'),
      width: 100,
    },
  ];
}

/**
 * 日志详情描述项
 * @param row 日志数据
 */
export function useDescriptionItems(
  row?: SystemLogApi.OperationLog,
): DescriptionsItemType[] {
  return [
    { label: $t('system.log.createTime'), content: row?.createTime },
    { label: $t('system.log.username'), content: row?.username ?? '' },
    { label: $t('system.log.name'), content: row?.name ?? '' },
    {
      label: $t('system.log.module'),
      content: getModuleLabel(row?.module),
    },
    {
      label: $t('system.log.action'),
      content: getActionLabel(row?.action),
    },
    { label: $t('system.log.method'), content: row?.method ?? '' },
    { label: $t('system.log.path'), content: row?.path ?? '' },
    {
      label: $t('system.log.status'),
      content:
        row?.status === 1 ? $t('system.log.success') : $t('system.log.fail'),
    },
    {
      label: $t('system.log.httpStatus'),
      content: String(row?.httpStatus ?? ''),
    },
    { label: $t('system.log.duration'), content: `${row?.durationMs ?? 0} ms` },
    { label: $t('system.log.ip'), content: row?.ip ?? '' },
    { label: $t('system.log.errorMessage'), content: row?.errorMessage ?? '' },
  ];
}
