import type { VbenFormSchema } from '#/adapter/form';
import type { VxeTableGridColumns } from '#/adapter/vxe-table';
import type { SystemNoticeApi } from '#/api';

import { getDeptList } from '#/api';
import { $t } from '#/locales';

/** 类型选项 */
export const NOTICE_TYPE_OPTIONS = [
  { label: $t('system.notice.typeNotice'), value: 1 },
  { label: $t('system.notice.typeAnnouncement'), value: 2 },
];

/** 状态选项 */
export const NOTICE_STATUS_OPTIONS = [
  { label: $t('system.notice.statusDraft'), value: 0 },
  { label: $t('system.notice.statusPublished'), value: 1 },
  { label: $t('system.notice.statusWithdrawn'), value: 2 },
];

/**
 * 列表搜索表单
 */
export function useNoticeGridFormSchema(): VbenFormSchema[] {
  return [
    {
      component: 'Input',
      componentProps: { allowClear: true },
      fieldName: 'title',
      label: $t('system.notice.titleLabel'),
    },
    {
      component: 'Select',
      componentProps: {
        allowClear: true,
        options: NOTICE_TYPE_OPTIONS,
      },
      fieldName: 'type',
      label: $t('system.notice.type'),
    },
    {
      component: 'Select',
      componentProps: {
        allowClear: true,
        options: NOTICE_STATUS_OPTIONS,
      },
      fieldName: 'status',
      label: $t('system.notice.status'),
    },
  ];
}

/**
 * 列表列配置
 */
export function useNoticeColumns(): VxeTableGridColumns<SystemNoticeApi.NoticeItem> {
  return [
    {
      field: 'title',
      minWidth: 240,
      title: $t('system.notice.titleLabel'),
    },
    {
      field: 'type',
      slots: { default: 'type' },
      title: $t('system.notice.type'),
      width: 100,
    },
    {
      field: 'status',
      slots: { default: 'status' },
      title: $t('system.notice.status'),
      width: 100,
    },
    {
      field: 'deptName',
      slots: { default: 'dept' },
      title: $t('system.notice.audience'),
      width: 160,
    },
    {
      field: 'publisherName',
      title: $t('system.notice.publisher'),
      width: 110,
    },
    {
      field: 'publishedAt',
      title: $t('system.notice.publishedAt'),
      width: 170,
    },
    {
      field: 'readCount',
      title: $t('system.notice.readCount'),
      width: 100,
    },
    {
      align: 'center',
      field: 'operation',
      fixed: 'right',
      slots: { default: 'action' },
      title: $t('system.notice.operation'),
      width: 220,
    },
  ];
}

/**
 * 创建/编辑表单
 */
export function useNoticeFormSchema(): VbenFormSchema[] {
  return [
    {
      component: 'Input',
      componentProps: { maxlength: 128, showCount: true },
      fieldName: 'title',
      label: $t('system.notice.titleLabel'),
      rules: 'required',
    },
    {
      component: 'RadioGroup',
      componentProps: {
        buttonStyle: 'solid',
        options: NOTICE_TYPE_OPTIONS,
      },
      defaultValue: 1,
      fieldName: 'type',
      label: $t('system.notice.type'),
      rules: 'required',
    },
    {
      component: 'ApiTreeSelect',
      componentProps: {
        allowClear: true,
        api: getDeptList,
        class: 'w-full',
        childrenField: 'children',
        labelField: 'name',
        placeholder: $t('system.notice.audienceAll'),
        valueField: 'id',
      },
      fieldName: 'deptId',
      help: $t('system.notice.audienceHelp'),
      label: $t('system.notice.audience'),
    },
    {
      component: 'Switch',
      defaultValue: false,
      fieldName: 'includeChild',
      help: $t('system.notice.includeChildHelp'),
      label: $t('system.notice.includeChild'),
    },
    {
      component: 'Input',
      componentProps: {
        maxlength: 20_000,
        rows: 6,
        showCount: true,
        type: 'textarea',
      },
      fieldName: 'content',
      label: $t('system.notice.content'),
      rules: 'required',
    },
    {
      component: 'Input',
      componentProps: { maxlength: 255 },
      fieldName: 'remark',
      label: $t('system.notice.remark'),
    },
  ];
}
