import type { VbenFormSchema } from '#/adapter/form';
import type { VxeTableGridColumns } from '#/adapter/vxe-table';
import type { SystemConfigApi } from '#/api';

import { z } from '#/adapter/form';
import { $t } from '#/locales';

/** 参数分类 */
export const CATEGORY_OPTIONS = [
  { label: $t('system.config.category.user'), value: 'user' },
  { label: $t('system.config.category.security'), value: 'security' },
  { label: $t('system.config.category.ui'), value: 'ui' },
  { label: $t('system.config.category.upload'), value: 'upload' },
  { label: $t('system.config.category.basic'), value: 'basic' },
];

/** 参数值类型 */
export const VALUE_TYPE_OPTIONS = [
  { label: $t('system.config.valueType.string'), value: 'string' },
  { label: $t('system.config.valueType.number'), value: 'number' },
  { label: $t('system.config.valueType.boolean'), value: 'boolean' },
  { label: $t('system.config.valueType.enum'), value: 'enum' },
  { label: $t('system.config.valueType.json'), value: 'json' },
  { label: $t('system.config.valueType.secret'), value: 'secret' },
];

/**
 * 列表搜索表单
 */
export function useConfigGridFormSchema(): VbenFormSchema[] {
  return [
    {
      component: 'Select',
      componentProps: {
        allowClear: true,
        options: CATEGORY_OPTIONS,
      },
      fieldName: 'category',
      label: $t('system.config.category.label'),
    },
    {
      component: 'Input',
      fieldName: 'keyword',
      label: $t('system.config.keyword'),
    },
  ];
}

/**
 * 列表列配置
 */
export function useConfigColumns(): VxeTableGridColumns<SystemConfigApi.Config> {
  return [
    {
      field: 'configKey',
      minWidth: 200,
      title: $t('system.config.configKey'),
    },
    {
      field: 'configValue',
      minWidth: 180,
      slots: { default: 'value' },
      title: $t('system.config.configValue'),
    },
    {
      field: 'category',
      slots: { default: 'category' },
      title: $t('system.config.category.label'),
      width: 100,
    },
    {
      field: 'isPublic',
      slots: { default: 'isPublic' },
      title: $t('system.config.isPublic'),
      width: 80,
    },
    {
      field: 'remark',
      minWidth: 190,
      title: $t('system.config.remark'),
    },
    {
      field: 'updateTime',
      title: $t('system.config.updateTime'),
      width: 160,
    },
    {
      align: 'center',
      field: 'operation',
      fixed: 'right',
      showOverflow: false,
      slots: { default: 'action' },
      title: $t('system.config.operation'),
      width: 215,
    },
  ];
}

/**
 * 编辑表单
 *
 * @param getIsEdit 是否编辑态，编辑时配置键与类型不可改
 */
export function useConfigFormSchema(
  getIsEdit: () => boolean,
): VbenFormSchema[] {
  return [
    {
      component: 'Input',
      componentProps: {
        disabled: getIsEdit(),
      },
      fieldName: 'configKey',
      help: $t('system.config.configKeyHelp'),
      label: $t('system.config.configKey'),
      rules: z
        .string()
        .regex(
          /^[a-z][a-zA-Z0-9]*(\.[a-zA-Z0-9]+)+$/,
          $t('system.config.configKeyFormat'),
        ),
    },
    {
      component: 'Select',
      componentProps: {
        disabled: getIsEdit(),
        options: VALUE_TYPE_OPTIONS,
      },
      fieldName: 'valueType',
      label: $t('system.config.valueType.label'),
      rules: 'required',
    },
    {
      component: 'Select',
      componentProps: {
        options: CATEGORY_OPTIONS,
      },
      defaultValue: 'basic',
      fieldName: 'category',
      label: $t('system.config.category.label'),
      rules: 'required',
    },
    {
      component: 'Input',
      componentProps: {
        placeholder: $t('system.config.configValuePlaceholder'),
      },
      fieldName: 'configValue',
      help: $t('system.config.configValueHelp'),
      label: $t('system.config.configValue'),
    },
    {
      component: 'Switch',
      defaultValue: false,
      fieldName: 'isPublic',
      help: $t('system.config.isPublicHelp'),
      label: $t('system.config.isPublic'),
    },
    {
      component: 'InputNumber',
      componentProps: {
        class: 'w-full',
        min: 0,
      },
      defaultValue: 0,
      fieldName: 'sort',
      label: $t('system.config.sort'),
    },
    {
      component: 'Input',
      componentProps: {
        rows: 2,
        type: 'textarea',
      },
      fieldName: 'remark',
      label: $t('system.config.remark'),
    },
  ];
}
