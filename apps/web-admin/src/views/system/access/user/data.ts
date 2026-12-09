import type { DescriptionsItemType } from '@vben/common-ui';

import type { VbenFormSchema } from '#/adapter/form';
import type { VxeTableGridColumns } from '#/adapter/vxe-table';
import type { SystemUserApi } from '#/api';

import { h } from 'vue';

import { useAccess } from '@vben/access';
import { useDictStore, useUserStore } from '@vben/stores';

import { Tag } from 'antdv-next';

import { z } from '#/adapter/form';
import { getDeptList, getPostOptions } from '#/api';
import { getRoleAll } from '#/api/system/role';
import { $t } from '#/locales';

const USER_GENDER_CODE = 'user_gender';
const PASSWORD_PATTERN = /^(?=.*[A-Za-z])(?=.*\d).+$/;

export function useFormSchema(): VbenFormSchema[] {
  const dictStore = useDictStore();
  const userStore = useUserStore();
  const { hasAccessByCodes } = useAccess();
  // 角色赋值需要单独的权限，避免只有用户编辑权限的人提权
  const canAssignRoles = hasAccessByCodes(['System:Role:Edit']);
  const isSuper = userStore.userInfo?.roles?.includes('super') ?? false;
  const fetchAssignableRoles = async () => {
    const roles = await getRoleAll();
    // 非超管不能把账号提升为超管
    return isSuper ? roles : roles.filter((role) => role.code !== 'super');
  };

  const rolesField: VbenFormSchema = {
    component: 'ApiSelect',
    componentProps: {
      allowClear: true,
      api: fetchAssignableRoles,
      class: 'w-full',
      labelField: 'name',
      mode: 'multiple',
      placeholder: $t('system.user.rolesPlaceholder'),
      valueField: 'code',
    },
    defaultValue: ['user'],
    fieldName: 'roles',
    label: $t('system.user.roles'),
  };

  const postsField: VbenFormSchema = {
    component: 'ApiSelect',
    componentProps: {
      allowClear: true,
      api: getPostOptions,
      class: 'w-full',
      labelField: 'name',
      mode: 'multiple',
      optionFilterProp: 'label',
      placeholder: $t('system.user.postsPlaceholder'),
      showSearch: true,
      valueField: 'id',
    },
    fieldName: 'postIds',
    help: $t('system.user.postsHelp'),
    label: $t('system.user.posts'),
  };

  return [
    {
      component: 'Input',
      fieldName: 'name',
      label: $t('system.user.name'),
      rules: 'required',
    },
    {
      component: 'Input',
      fieldName: 'username',
      help: $t('system.user.accountHelp'),
      label: $t('system.user.account'),
      rules: z
        .string()
        .min(2, $t('ui.formRules.minLength', [$t('system.user.account'), 2]))
        .max(64, $t('ui.formRules.maxLength', [$t('system.user.account'), 64])),
    },
    {
      component: 'InputPassword',
      componentProps: {
        autocomplete: 'new-password',
        class: 'w-full',
      },
      fieldName: 'password',
      help: $t('system.user.passwordHelp'),
      label: $t('system.user.password'),
      rules: z
        .string()
        .max(64, $t('ui.formRules.maxLength', [$t('system.user.password'), 64]))
        .refine(
          (value) =>
            !value || (value.length >= 8 && PASSWORD_PATTERN.test(value)),
          {
            message: $t('system.user.passwordRule'),
          },
        )
        .optional(),
    },
    {
      component: 'ApiTreeSelect',
      componentProps: {
        allowClear: true,
        api: getDeptList,
        class: 'w-full',
        labelField: 'name',
        valueField: 'id',
        childrenField: 'children',
      },
      fieldName: 'deptId',
      label: $t('system.user.dept'),
      rules: 'required',
    },
    ...(canAssignRoles ? [rolesField] : []),
    postsField,
    {
      component: 'RadioGroup',
      componentProps: () => ({
        buttonStyle: 'solid',
        options: dictStore.getDictSync(USER_GENDER_CODE),
        optionType: 'button',
      }),
      fieldName: 'gender',
      label: $t('system.user.gender'),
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
      label: $t('system.user.status'),
    },
    {
      component: 'Textarea',
      fieldName: 'remark',
      label: $t('system.user.remark'),
    },
  ];
}

export function useGridFormSchema(): VbenFormSchema[] {
  const dictStore = useDictStore();
  return [
    {
      component: 'Input',
      fieldName: 'name',
      label: $t('system.user.name'),
    },
    {
      component: 'Input',
      fieldName: 'username',
      label: $t('system.user.account'),
    },
    {
      component: 'ApiSelect',
      componentProps: {
        allowClear: true,
        api: () => dictStore.getDict(USER_GENDER_CODE),
        class: 'w-full',
      },
      fieldName: 'gender',
      label: $t('system.user.gender'),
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
      label: $t('system.user.status'),
    },
    {
      component: 'Input',
      fieldName: 'remark',
      label: $t('system.user.remark'),
    },
    {
      component: 'RangePicker',
      fieldName: 'createTime',
      label: $t('system.user.createTime'),
    },
  ];
}

/**
 * 用户详情描述列表项
 * @param row 用户数据
 */
export function useDescriptionItems(
  row?: SystemUserApi.SystemUser,
): DescriptionsItemType[] {
  const dictStore = useDictStore();
  const enabled = row?.status === 1;
  return [
    { label: $t('system.user.name'), content: row?.name },
    { label: $t('system.user.account'), content: row?.username },
    { label: $t('system.user.id'), content: row?.id },
    {
      label: $t('system.user.dept'),
      content: row?.deptName ?? row?.deptId ?? '',
    },
    {
      label: $t('system.user.roles'),
      content: (row?.roleNames ?? row?.roles ?? []).join('、'),
    },
    {
      label: $t('system.user.posts'),
      content: (row?.postNames ?? []).join('、'),
    },
    {
      label: $t('system.user.gender'),
      content: dictStore.getDictLabel(USER_GENDER_CODE, row?.gender ?? 0) ?? '',
    },
    {
      label: $t('system.user.status'),
      content: () =>
        h(
          Tag,
          {
            color: enabled ? 'success' : 'error',
          },
          {
            default: () =>
              enabled ? $t('common.enabled') : $t('common.disabled'),
          },
        ),
    },
    { label: $t('system.user.createTime'), content: row?.createTime },
    { label: $t('system.user.remark'), content: row?.remark ?? '' },
  ];
}

export function useColumns(
  onStatusChange?: (
    newStatus: any,
    row: SystemUserApi.SystemUser,
  ) => PromiseLike<boolean | undefined>,
): VxeTableGridColumns {
  return [
    {
      fixed: 'left',
      type: 'checkbox',
      width: 50,
    },
    {
      field: 'name',
      title: $t('system.user.name'),
      width: 160,
    },
    {
      field: 'username',
      title: $t('system.user.account'),
      width: 160,
    },
    {
      field: 'deptName',
      title: $t('system.user.dept'),
      width: 140,
    },
    {
      field: 'roles',
      formatter: ({ row }) => (row.roleNames ?? row.roles ?? []).join('、'),
      title: $t('system.user.roles'),
      width: 140,
    },
    {
      field: 'postNames',
      formatter: ({ row }) => (row.postNames ?? []).join('、'),
      title: $t('system.user.posts'),
      width: 140,
    },
    {
      cellRender: {
        name: 'CellDict',
        props: { code: USER_GENDER_CODE },
      },
      field: 'gender',
      title: $t('system.user.gender'),
      width: 100,
    },
    {
      cellRender: {
        attrs: { beforeChange: onStatusChange },
        name: onStatusChange ? 'CellSwitch' : 'CellTag',
      },
      field: 'status',
      title: $t('system.user.status'),
      width: 100,
    },
    {
      field: 'remark',
      minWidth: 100,
      title: $t('system.user.remark'),
    },
    {
      field: 'createTime',
      title: $t('system.user.createTime'),
      width: 200,
    },
    {
      align: 'center',
      field: 'operation',
      fixed: 'right',
      slots: { default: 'action' },
      title: $t('system.user.operation'),
      width: 180,
    },
  ];
}
