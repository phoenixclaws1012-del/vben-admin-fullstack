import type { VbenFormSchema } from '#/adapter/form';
import type { VxeTableGridColumns } from '#/adapter/vxe-table';
import type { SystemJobApi } from '#/api';

import { $t } from '#/locales';

/**
 * 列表搜索表单
 */
export function useJobGridFormSchema(): VbenFormSchema[] {
  return [
    {
      component: 'Input',
      componentProps: { allowClear: true },
      fieldName: 'name',
      label: $t('system.job.name'),
    },
    {
      component: 'Select',
      componentProps: {
        allowClear: true,
        options: [
          { label: $t('system.job.statusEnabled'), value: 1 },
          { label: $t('system.job.statusDisabled'), value: 0 },
        ],
      },
      fieldName: 'status',
      label: $t('system.job.status'),
    },
  ];
}

/**
 * 列表列配置
 */
export function useJobColumns(): VxeTableGridColumns<SystemJobApi.JobItem> {
  return [
    {
      field: 'name',
      minWidth: 165,
      title: $t('system.job.name'),
    },
    {
      field: 'handlerLabel',
      minWidth: 135,
      title: $t('system.job.handler'),
    },
    {
      field: 'cron',
      minWidth: 125,
      slots: { default: 'cron' },
      title: $t('system.job.cron'),
    },
    {
      field: 'status',
      slots: { default: 'status' },
      title: $t('system.job.status'),
      width: 95,
    },
    {
      field: 'retryTimes',
      slots: { default: 'retryPolicy' },
      title: $t('system.job.retryPolicy'),
      width: 115,
    },
    {
      field: 'lastRunAt',
      slots: { default: 'lastRun' },
      title: $t('system.job.lastRun'),
      width: 155,
      showOverflow: 'tooltip',
    },
    {
      field: 'remark',
      minWidth: 150,
      showOverflow: 'tooltip',
      title: $t('system.job.remark'),
    },
    {
      align: 'center',
      field: 'operation',
      fixed: 'right',
      showOverflow: false,
      slots: { default: 'action' },
      title: $t('system.job.operation'),
      width: 215,
    },
  ];
}

/**
 * 创建/编辑表单
 *
 * @param handlerOptions 处理器选项
 */
export function useJobFormSchema(
  handlerOptions: Array<{ label: string; value: string }>,
): VbenFormSchema[] {
  return [
    {
      component: 'Input',
      componentProps: { maxlength: 64 },
      fieldName: 'name',
      label: $t('system.job.name'),
      rules: 'required',
    },
    {
      component: 'Select',
      componentProps: {
        options: handlerOptions,
        placeholder: $t('system.job.handlerPlaceholder'),
      },
      fieldName: 'handler',
      label: $t('system.job.handler'),
      rules: 'required',
    },
    {
      component: 'Input',
      componentProps: {
        placeholder: '*/30 * * * *',
      },
      fieldName: 'cron',
      help: $t('system.job.cronHelp'),
      label: $t('system.job.cron'),
      rules: 'required',
    },
    {
      component: 'RadioGroup',
      componentProps: {
        buttonStyle: 'solid',
        options: [
          { label: $t('system.job.statusDisabled'), value: 0 },
          { label: $t('system.job.statusEnabled'), value: 1 },
        ],
      },
      defaultValue: 0,
      fieldName: 'status',
      label: $t('system.job.status'),
    },
    {
      component: 'InputNumber',
      componentProps: {
        max: 5,
        min: 0,
        precision: 0,
        style: { width: '100%' },
      },
      defaultValue: 0,
      fieldName: 'retryTimes',
      help: $t('system.job.retryTimesHelp'),
      label: $t('system.job.retryTimes'),
    },
    {
      component: 'InputNumber',
      componentProps: {
        max: 300,
        min: 1,
        precision: 0,
        style: { width: '100%' },
      },
      defaultValue: 60,
      fieldName: 'retryInterval',
      help: $t('system.job.retryIntervalHelp'),
      label: $t('system.job.retryInterval'),
    },
    {
      component: 'Input',
      componentProps: { maxlength: 255, rows: 3, type: 'textarea' },
      fieldName: 'remark',
      label: $t('system.job.remark'),
    },
  ];
}
