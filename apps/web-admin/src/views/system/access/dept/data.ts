import type { VxeTableGridColumns } from '@vben/plugins/vxe-table';
import type { Recordable } from '@vben/types';

import type { VbenFormSchema } from '#/adapter/form';
import type { OnActionClickFn } from '#/adapter/vxe-table';
import type { SystemDeptApi } from '#/api/system/dept';

import { z } from '#/adapter/form';
import { getDeptList } from '#/api/system/dept';
import { getUserOptions } from '#/api/system/user';
import { $t } from '#/locales';

/**
 * 获取编辑表单的字段配置。如果没有使用多语言，可以直接export一个数组常量
 */
export function useSchema(): VbenFormSchema[] {
  return [
    {
      component: 'Input',
      fieldName: 'name',
      label: $t('system.dept.deptName'),
      rules: z
        .string()
        .min(2, $t('ui.formRules.minLength', [$t('system.dept.deptName'), 2]))
        .max(
          20,
          $t('ui.formRules.maxLength', [$t('system.dept.deptName'), 20]),
        ),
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
      fieldName: 'pid',
      label: $t('system.dept.parentDept'),
    },
    {
      component: 'ApiSelect',
      componentProps: {
        allowClear: true,
        api: () => getUserOptions(),
        class: 'w-full',
        labelField: 'name',
        // 下拉里带上所属部门，避免同名用户无法区分
        labelFn: (item: Recordable<any>) => {
          const dept = item.deptName ? `（${item.deptName}）` : '';
          const disabled = item.disabled
            ? `（${$t('system.dept.leaderDisabled')}）`
            : '';
          return `${item.name}${dept}${disabled}`;
        },
        optionFilterProp: 'label',
        placeholder: $t('system.dept.leaderPlaceholder'),
        showSearch: true,
        valueField: 'id',
      },
      fieldName: 'leaderId',
      help: $t('system.dept.leaderHelp'),
      label: $t('system.dept.leader'),
    },
    {
      component: 'Input',
      componentProps: {
        maxLength: 32,
      },
      fieldName: 'phone',
      label: $t('system.dept.phone'),
    },
    {
      component: 'Input',
      componentProps: {
        maxLength: 128,
      },
      fieldName: 'email',
      label: $t('system.dept.email'),
    },
    {
      component: 'InputNumber',
      componentProps: {
        class: 'w-full',
        min: 0,
      },
      defaultValue: 0,
      fieldName: 'sort',
      help: $t('system.dept.sortHelp'),
      label: $t('system.dept.sort'),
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
      label: $t('system.dept.status'),
    },
    {
      component: 'Textarea',
      componentProps: {
        maxLength: 50,
        rows: 3,
        showCount: true,
      },
      fieldName: 'remark',
      label: $t('system.dept.remark'),
      rules: z
        .string()
        .max(50, $t('ui.formRules.maxLength', [$t('system.dept.remark'), 50]))
        .optional(),
    },
  ];
}

/**
 * 获取表格列配置
 * @description 使用函数的形式返回列数据而不是直接export一个Array常量，是为了响应语言切换时重新翻译表头
 * @param onActionClick 表格操作按钮点击事件
 */
export function useColumns(
  onActionClick?: OnActionClickFn<SystemDeptApi.SystemDept>,
): VxeTableGridColumns<SystemDeptApi.SystemDept> {
  return [
    {
      // 只在这一列显示拖拽手柄，避免整行可拖影响点击与选择
      align: 'center',
      dragSort: true,
      field: 'drag',
      fixed: 'left',
      resizable: false,
      showOverflow: false,
      title: '',
      width: 44,
    },
    {
      align: 'left',
      field: 'name',
      fixed: 'left',
      title: $t('system.dept.deptName'),
      treeNode: true,
      width: 150,
    },
    {
      field: 'leaderName',
      formatter: ({ row }) => {
        if (!row.leaderName) return $t('system.dept.leaderEmpty');
        return row.leaderStatus === 0
          ? `${row.leaderName}（${$t('system.dept.leaderDisabled')}）`
          : row.leaderName;
      },
      title: $t('system.dept.leader'),
      width: 130,
    },
    {
      field: 'phone',
      title: $t('system.dept.phone'),
      width: 130,
    },
    {
      cellRender: { name: 'CellTag' },
      field: 'status',
      title: $t('system.dept.status'),
      width: 100,
    },
    {
      field: 'createTime',
      title: $t('system.dept.createTime'),
      width: 180,
    },
    {
      field: 'remark',
      title: $t('system.dept.remark'),
    },
    {
      align: 'right',
      cellRender: {
        attrs: {
          nameField: 'name',
          nameTitle: $t('system.dept.name'),
          onClick: onActionClick,
        },
        name: 'CellOperation',
        options: [
          {
            code: 'append',
            text: '新增下级',
            auth: 'System:Dept:Create',
          },
          {
            code: 'edit', // 默认的编辑按钮
            auth: 'System:Dept:Edit',
          },
          {
            code: 'merge',
            text: $t('system.dept.merge'),
            auth: 'System:Dept:Edit',
          },
          {
            code: 'leaderLog',
            text: $t('system.dept.leaderLog'),
            auth: 'System:Dept:List',
          },
          {
            code: 'delete', // 默认的删除按钮
            auth: 'System:Dept:Delete',
            disabled: (row: SystemDeptApi.SystemDept) => {
              return !!(row.children && row.children.length > 0);
            },
          },
        ],
        props: {
          menuCodes: ['merge', 'leaderLog', 'delete'],
          mode: 'menu',
        },
      },
      field: 'operation',
      fixed: 'right',
      headerAlign: 'center',
      showOverflow: false,
      title: $t('system.dept.operation'),
      width: 200,
    },
  ];
}
