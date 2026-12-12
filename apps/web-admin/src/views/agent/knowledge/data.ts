import type { VbenFormProps } from '@vben/common-ui';

import type { VbenFormSchema } from '#/adapter/form';
import type { VxeTableGridColumns } from '#/adapter/vxe-table';

import { KNOWLEDGE_STATUS_META } from '../shared/status';

/**
 * 知识库列表的表格与搜索配置。
 *
 * 文档只作为 `search_knowledge` 的资料源；状态筛选直接由状态元数据生成，
 * 新增状态时不用再改页面。
 */

/** 状态筛选项 */
export const statusOptions = (
  Object.keys(KNOWLEDGE_STATUS_META) as Array<
    keyof typeof KNOWLEDGE_STATUS_META
  >
).map((value) => ({ label: KNOWLEDGE_STATUS_META[value].label, value }));

/** 列表搜索项 */
export const knowledgeFormOptions: VbenFormProps = {
  schema: [
    {
      component: 'Input',
      componentProps: { placeholder: '按标题搜索' },
      fieldName: 'keyword',
      label: '标题',
    },
    {
      component: 'Select',
      componentProps: {
        allowClear: true,
        options: statusOptions,
        placeholder: '全部状态',
      },
      fieldName: 'status',
      label: '状态',
    },
  ] as VbenFormSchema[],
  submitOnChange: true,
};

/** 列表列 */
export function useKnowledgeColumns(): VxeTableGridColumns {
  return [
    {
      field: 'title',
      minWidth: 220,
      slots: { default: 'title' },
      title: '文档',
    },
    {
      field: 'status',
      slots: { default: 'status' },
      title: '状态',
      width: 100,
    },
    {
      field: 'lastError',
      minWidth: 180,
      slots: { default: 'lastError' },
      title: '失败原因',
    },
    { field: 'version', title: '版本', width: 70 },
    { field: 'chunkCount', title: '切片', width: 70 },
    {
      field: 'aclScope',
      slots: { default: 'aclScope' },
      title: '可见范围',
      width: 160,
    },
    {
      field: 'updatedAt',
      slots: { default: 'updatedAt' },
      title: '更新时间',
      width: 170,
    },
    {
      field: 'action',
      fixed: 'right',
      slots: { default: 'action' },
      title: '操作',
      width: 180,
    },
  ];
}

/** 导出列：与表格字段顺序一致，不含操作列 */
export const knowledgeExportColumns = [
  { key: 'title', title: '文档' },
  { key: 'status', title: '状态' },
  { key: 'lastError', title: '失败原因' },
  { key: 'version', title: '版本' },
  { key: 'chunkCount', title: '切片' },
  { key: 'aclScope', title: '可见范围' },
  { key: 'updatedAt', title: '更新时间' },
];
