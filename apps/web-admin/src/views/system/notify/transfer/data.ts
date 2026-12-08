import type { VbenFormSchema } from '#/adapter/form';
import type { VxeTableGridColumns } from '#/adapter/vxe-table';
import type { SystemTransferApi } from '#/api';

import { $t } from '#/locales';

/** 任务类型选项 */
export const TRANSFER_KIND_OPTIONS = [
  { label: $t('system.transfer.kindImport'), value: 'import' },
  { label: $t('system.transfer.kindExport'), value: 'export' },
];

/** 业务模块选项 */
export const TRANSFER_MODULE_OPTIONS = [
  { label: $t('system.transfer.moduleUser'), value: 'user' },
  { label: $t('system.transfer.moduleOperationLog'), value: 'operationLog' },
  { label: $t('system.transfer.moduleLoginLog'), value: 'loginLog' },
  { label: $t('system.transfer.moduleDict'), value: 'dict' },
];

/** 任务状态选项 */
export const TRANSFER_STATUS_OPTIONS = [
  { label: $t('system.transfer.statusPending'), value: 'pending' },
  { label: $t('system.transfer.statusRunning'), value: 'running' },
  { label: $t('system.transfer.statusSuccess'), value: 'success' },
  { label: $t('system.transfer.statusPartial'), value: 'partial' },
  { label: $t('system.transfer.statusFailed'), value: 'failed' },
];

/**
 * 类型/模块/状态的展示文案
 *
 * @param value 选项值
 * @param options 选项列表
 */
function labelOf(
  value: string,
  options: Array<{ label: string; value: string }>,
): string {
  return options.find((item) => item.value === value)?.label ?? value;
}

/** 类型文案 */
export function kindLabel(value: string) {
  return labelOf(value, TRANSFER_KIND_OPTIONS);
}

/** 模块文案 */
export function moduleLabel(value: string) {
  return labelOf(value, TRANSFER_MODULE_OPTIONS);
}

/** 状态文案 */
export function statusLabel(value: string) {
  return labelOf(value, TRANSFER_STATUS_OPTIONS);
}

/**
 * 列表搜索表单
 */
export function useTransferGridFormSchema(): VbenFormSchema[] {
  return [
    {
      component: 'Select',
      componentProps: {
        allowClear: true,
        options: TRANSFER_KIND_OPTIONS,
      },
      fieldName: 'kind',
      label: $t('system.transfer.kind'),
    },
    {
      component: 'Select',
      componentProps: {
        allowClear: true,
        options: TRANSFER_MODULE_OPTIONS,
      },
      fieldName: 'module',
      label: $t('system.transfer.module'),
    },
    {
      component: 'Select',
      componentProps: {
        allowClear: true,
        options: TRANSFER_STATUS_OPTIONS,
      },
      fieldName: 'status',
      label: $t('system.transfer.status'),
    },
  ];
}

/**
 * 列表列配置
 */
export function useTransferColumns(): VxeTableGridColumns<SystemTransferApi.TransferTaskItem> {
  return [
    {
      field: 'kind',
      slots: { default: 'kind' },
      title: $t('system.transfer.kind'),
      width: 80,
    },
    {
      field: 'module',
      slots: { default: 'module' },
      title: $t('system.transfer.module'),
      width: 100,
    },
    {
      field: 'fileName',
      minWidth: 180,
      title: $t('system.transfer.fileName'),
    },
    {
      align: 'right',
      field: 'total',
      title: $t('system.transfer.total'),
      width: 80,
    },
    {
      align: 'right',
      field: 'success',
      title: $t('system.transfer.success'),
      width: 80,
    },
    {
      align: 'right',
      field: 'failed',
      title: $t('system.transfer.failed'),
      width: 80,
    },
    {
      field: 'status',
      slots: { default: 'status' },
      title: $t('system.transfer.status'),
      width: 100,
    },
    {
      field: 'message',
      minWidth: 160,
      title: $t('system.transfer.message'),
    },
    {
      field: 'operatorName',
      title: $t('system.transfer.operator'),
      width: 90,
    },
    {
      field: 'createTime',
      title: $t('system.transfer.createTime'),
      width: 160,
    },
    {
      align: 'center',
      field: 'operation',
      fixed: 'right',
      slots: { default: 'action' },
      title: $t('system.transfer.operation'),
      width: 160,
    },
  ];
}
