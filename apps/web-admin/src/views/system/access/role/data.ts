import type { VbenFormSchema } from '#/adapter/form';
import type { OnActionClickFn, VxeTableGridColumns } from '#/adapter/vxe-table';
import type { SystemRoleApi } from '#/api';

import { useUserStore } from '@vben/stores';

import { z } from '#/adapter/form';
import { getDeptList } from '#/api';
import { $t } from '#/locales';

/** 数据范围选项 */
export function getDataScopeOptions() {
  return [1, 2, 3, 4, 5, 6].map((value) => ({
    label: $t(`system.role.dataScopes.${value}`),
    value,
  }));
}

export function useFormSchema(): VbenFormSchema[] {
  const userStore = useUserStore();
  const isSuper = userStore.userInfo?.roles?.includes('super') ?? false;

  return [
    {
      component: 'Input',
      fieldName: 'name',
      label: $t('system.role.roleName'),
      rules: 'required',
    },
    {
      component: 'Input',
      fieldName: 'code',
      help: $t('system.role.codeHelp'),
      label: $t('system.role.code'),
      rules: z
        .string()
        .min(2, $t('ui.formRules.minLength', [$t('system.role.code'), 2]))
        .max(64, $t('ui.formRules.maxLength', [$t('system.role.code'), 64]))
        .regex(/^[a-z][a-z0-9_]*$/, $t('system.role.codeFormat')),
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
      label: $t('system.role.status'),
    },
    ...(isSuper
      ? [
          {
            component: 'Select' as const,
            componentProps: {
              class: 'w-full',
              options: getDataScopeOptions(),
            },
            defaultValue: 5,
            fieldName: 'dataScope',
            help: $t('system.role.dataScopeHelp'),
            label: $t('system.role.dataScope'),
          },
          {
            component: 'ApiTreeSelect' as const,
            componentProps: {
              api: getDeptList,
              childrenField: 'children',
              class: 'w-full',
              labelField: 'name',
              multiple: true,
              treeCheckable: true,
              valueField: 'id',
            },
            dependencies: {
              show: (values: Record<string, any>) =>
                Number(values.dataScope) === 2,
              triggerFields: ['dataScope'],
            },
            fieldName: 'deptIds',
            help: $t('system.role.deptIdsHelp'),
            label: $t('system.role.deptIds'),
          },
        ]
      : []),
    {
      component: 'Textarea',
      fieldName: 'remark',
      label: $t('system.role.remark'),
    },
    {
      component: 'Input',
      fieldName: 'permissions',
      formItemClass: 'items-start',
      label: $t('system.role.setPermissions'),
      modelPropName: 'modelValue',
    },
  ];
}

export function useGridFormSchema(): VbenFormSchema[] {
  return [
    {
      component: 'Input',
      fieldName: 'name',
      label: $t('system.role.roleName'),
    },
    {
      component: 'Select',
      componentProps: {
        allowClear: true,
        options: [
          { label: $t('common.enabled'), value: 1 },
          { label: $t('common.disabled'), value: 0 },
        ],
      },
      fieldName: 'status',
      label: $t('system.role.status'),
    },
    {
      component: 'Input',
      fieldName: 'remark',
      label: $t('system.role.remark'),
    },
    {
      component: 'RangePicker',
      fieldName: 'createTime',
      label: $t('system.role.createTime'),
    },
  ];
}

export function useColumns<T = SystemRoleApi.SystemRole>(
  onActionClick: OnActionClickFn<T>,
  onStatusChange?: (newStatus: any, row: T) => PromiseLike<boolean | undefined>,
): VxeTableGridColumns {
  return [
    {
      field: 'name',
      title: $t('system.role.roleName'),
      width: 160,
    },
    {
      field: 'code',
      title: $t('system.role.code'),
      width: 140,
    },
    {
      cellRender: {
        attrs: { beforeChange: onStatusChange },
        name: onStatusChange ? 'CellSwitch' : 'CellTag',
      },
      field: 'status',
      title: $t('system.role.status'),
      width: 100,
    },
    {
      field: 'remark',
      minWidth: 100,
      title: $t('system.role.remark'),
    },
    {
      field: 'dataScope',
      slots: { default: 'dataScope' },
      title: $t('system.role.dataScope'),
      width: 130,
    },
    {
      field: 'memberCount',
      title: $t('system.role.memberCount'),
      width: 90,
    },
    {
      field: 'createTime',
      title: $t('system.role.createTime'),
      width: 170,
    },
    {
      align: 'center',
      cellRender: {
        attrs: {
          nameField: 'name',
          nameTitle: $t('system.role.name'),
          onClick: onActionClick,
        },
        name: 'CellOperation',
        options: [
          {
            auth: 'System:Role:List',
            code: 'members',
            text: $t('system.role.members'),
          },
          {
            auth: 'System:Role:List',
            code: 'compare',
            text: $t('system.role.compare'),
          },
          {
            auth: 'System:Role:List',
            code: 'scopeLog',
            text: $t('system.role.scopeLog'),
          },
          {
            auth: 'System:Role:Create',
            code: 'copy',
            text: $t('system.role.copy'),
          },
          { code: 'edit', auth: 'System:Role:Edit' },
          { code: 'delete', auth: 'System:Role:Delete' },
        ],
        props: {
          menuCodes: ['compare', 'scopeLog', 'copy', 'delete'],
          mode: 'menu',
        },
      },
      field: 'operation',
      fixed: 'right',
      title: $t('system.role.operation'),
      width: 200,
    },
  ];
}
