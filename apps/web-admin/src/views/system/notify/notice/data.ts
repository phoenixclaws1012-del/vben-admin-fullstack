import type { VbenFormSchema } from '#/adapter/form';
import type { VxeTableGridColumns } from '#/adapter/vxe-table';
import type { SystemNoticeApi } from '#/api';

import { z } from '#/adapter/form';
import { getDeptList } from '#/api';
import { $t } from '#/locales';

/** 正文纯文本长度上限，与后端 DTO 校验保持一致 */
const CONTENT_MAX_LENGTH = 20_000;

/** 富文本转纯文本，用于空内容与长度校验 */
function htmlToText(html?: string): string {
  return (html ?? '')
    .replaceAll(/<(script|style)[\s\S]*?<\/\1>/gi, '')
    .replaceAll(/<br\s*\/?>/gi, '\n')
    .replaceAll(/<\/(p|div|li|h[1-6])>/gi, '\n')
    .replaceAll(/<[^>]*>/g, '')
    .replaceAll(/&nbsp;/gi, ' ')
    .replaceAll(/&lt;/gi, '<')
    .replaceAll(/&gt;/gi, '>')
    .replaceAll(/&amp;/gi, '&')
    .trim();
}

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
      component: 'RichEditor',
      componentProps: {
        maxHeight: 320,
        minHeight: 240,
      },
      fieldName: 'content',
      // 编辑器较高，标签顶对齐，避免竖向居中后悬在半空
      formItemClass: 'items-start',
      labelClass: 'pt-2',
      label: $t('system.notice.content'),
      rules: z
        .string()
        .refine((value) => htmlToText(value).length > 0, {
          message: $t('ui.formRules.required', [$t('system.notice.content')]),
        })
        .refine((value) => htmlToText(value).length <= CONTENT_MAX_LENGTH, {
          message: $t('ui.formRules.maxLength', [
            $t('system.notice.content'),
            CONTENT_MAX_LENGTH,
          ]),
        }),
    },
    {
      component: 'Input',
      componentProps: { maxlength: 255 },
      fieldName: 'remark',
      label: $t('system.notice.remark'),
    },
  ];
}
