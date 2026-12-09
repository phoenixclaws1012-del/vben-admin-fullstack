import type { VbenFormSchema } from '#/adapter/form';
import type { OnActionClickFn, VxeTableGridColumns } from '#/adapter/vxe-table';
import type { SystemPostApi } from '#/api';

import { z } from '#/adapter/form';
import { $t } from '#/locales';

/** 状态选项，列表筛选用字符串，保持与查询参数一致 */
function getStatusOptions() {
  return [
    { label: $t('common.enabled'), value: '1' },
    { label: $t('common.disabled'), value: '0' },
  ];
}

/** 岗位编辑表单 */
export function useFormSchema(): VbenFormSchema[] {
  return [
    {
      component: 'Input',
      fieldName: 'name',
      label: $t('system.post.postName'),
      rules: z
        .string()
        .min(1, $t('ui.formRules.required', [$t('system.post.postName')]))
        .max(
          64,
          $t('ui.formRules.maxLength', [$t('system.post.postName'), 64]),
        ),
    },
    {
      component: 'Input',
      fieldName: 'code',
      help: $t('system.post.codeHelp'),
      label: $t('system.post.code'),
      rules: z
        .string()
        .min(2, $t('ui.formRules.minLength', [$t('system.post.code'), 2]))
        .max(64, $t('ui.formRules.maxLength', [$t('system.post.code'), 64]))
        .regex(/^[a-z][a-z0-9_-]*$/i, $t('system.post.codeFormat')),
    },
    {
      component: 'RadioGroup',
      componentProps: {
        buttonStyle: 'solid',
        options: [
          { label: $t('common.enabled'), value: 1 },
          { label: $t('common.disabled'), value: 0 },
        ],
        optionType: 'button',
      },
      defaultValue: 1,
      fieldName: 'status',
      label: $t('system.post.status'),
    },
    {
      component: 'InputNumber',
      componentProps: {
        class: 'w-full',
        max: 9999,
        min: 0,
      },
      defaultValue: 0,
      fieldName: 'sort',
      help: $t('system.post.sortHelp'),
      label: $t('system.post.sort'),
    },
    {
      component: 'Textarea',
      componentProps: {
        maxLength: 255,
        rows: 3,
      },
      fieldName: 'remark',
      label: $t('system.post.remark'),
    },
  ];
}

/** 岗位列表搜索表单 */
export function useGridFormSchema(): VbenFormSchema[] {
  return [
    {
      component: 'Input',
      fieldName: 'name',
      label: $t('system.post.postName'),
    },
    {
      component: 'Input',
      fieldName: 'code',
      label: $t('system.post.code'),
    },
    {
      component: 'Select',
      componentProps: {
        allowClear: true,
        options: getStatusOptions(),
      },
      fieldName: 'status',
      label: $t('system.post.status'),
    },
  ];
}

/** 岗位列表列 */
export function useColumns(
  onActionClick: OnActionClickFn<SystemPostApi.SystemPost>,
): VxeTableGridColumns<SystemPostApi.SystemPost> {
  return [
    {
      field: 'name',
      minWidth: 140,
      title: $t('system.post.postName'),
    },
    {
      field: 'code',
      minWidth: 140,
      title: $t('system.post.code'),
    },
    {
      field: 'memberCount',
      title: $t('system.post.memberCount'),
      width: 110,
    },
    {
      field: 'sort',
      title: $t('system.post.sort'),
      width: 90,
    },
    {
      cellRender: { name: 'CellTag' },
      field: 'status',
      title: $t('system.post.status'),
      width: 100,
    },
    {
      field: 'remark',
      minWidth: 160,
      showOverflow: 'tooltip',
      title: $t('system.post.remark'),
    },
    {
      field: 'createTime',
      title: $t('system.post.createTime'),
      width: 180,
    },
    {
      align: 'center',
      cellRender: {
        attrs: {
          nameField: 'name',
          nameTitle: $t('system.post.postName'),
          onClick: onActionClick,
        },
        name: 'CellOperation',
        options: [
          {
            code: 'members',
            auth: 'System:Post:List',
            text: $t('system.post.members'),
          },
          { code: 'edit', auth: 'System:Post:Edit' },
          { code: 'delete', auth: 'System:Post:Delete' },
        ],
        props: {
          menuCodes: ['delete'],
          mode: 'menu',
        },
      },
      field: 'operation',
      fixed: 'right',
      showOverflow: false,
      title: $t('system.post.operation'),
      width: 180,
    },
  ];
}
