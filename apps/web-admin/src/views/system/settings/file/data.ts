import type { VbenFormSchema } from '#/adapter/form';
import type { OnActionClickFn, VxeTableGridColumns } from '#/adapter/vxe-table';
import type { SystemFileApi } from '#/api';

import { $t } from '#/locales';

/** 业务类型选项 */
function getBizTypeOptions() {
  return [
    { label: $t('system.file.bizTypeCommon'), value: 'common' },
    { label: $t('system.file.bizTypeAvatar'), value: 'avatar' },
    { label: $t('system.file.bizTypeNotice'), value: 'notice' },
    { label: $t('system.file.bizTypeImport'), value: 'import' },
    { label: $t('system.file.bizTypeKnowledge'), value: 'knowledge' },
    {
      label: $t('system.file.bizTypeAgentWorkspace'),
      value: 'agent-workspace',
    },
  ];
}

/** 文件列表搜索表单 */
export function useGridFormSchema(): VbenFormSchema[] {
  return [
    {
      component: 'Input',
      fieldName: 'name',
      label: $t('system.file.fileName'),
    },
    {
      component: 'Select',
      componentProps: {
        allowClear: true,
        options: getBizTypeOptions(),
      },
      fieldName: 'bizType',
      label: $t('system.file.bizType'),
    },
    {
      component: 'Input',
      fieldName: 'uploader',
      label: $t('system.file.uploader'),
    },
  ];
}

/** 字节数转可读大小 */
export function formatBytes(value: number = 0) {
  const size = value;
  if (!size) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  const index = Math.min(
    units.length - 1,
    Math.floor(Math.log(size) / Math.log(1024)),
  );
  const scaled = size / 1024 ** index;
  return `${scaled >= 10 || index === 0 ? Math.round(scaled) : scaled.toFixed(1)} ${units[index]}`;
}

/** 是否可在浏览器内预览 */
export function isPreviewable(mime: string) {
  return mime.startsWith('image/') || mime === 'application/pdf';
}

/** 文件列表列 */
export function useColumns(
  onActionClick: OnActionClickFn<SystemFileApi.SystemFile>,
): VxeTableGridColumns<SystemFileApi.SystemFile> {
  return [
    {
      field: 'name',
      minWidth: 180,
      showOverflow: 'tooltip',
      title: $t('system.file.fileName'),
    },
    {
      field: 'bizType',
      formatter: ({ cellValue }) => {
        return (
          getBizTypeOptions().find((item) => item.value === cellValue)?.label ??
          cellValue
        );
      },
      title: $t('system.file.bizType'),
      width: 110,
    },
    {
      field: 'size',
      formatter: ({ cellValue }) => formatBytes(Number(cellValue)),
      title: $t('system.file.size'),
      width: 90,
    },
    {
      field: 'mime',
      minWidth: 150,
      showOverflow: 'tooltip',
      title: $t('system.file.mime'),
    },
    {
      field: 'refCount',
      title: $t('system.file.refCount'),
      width: 70,
    },
    {
      field: 'uploaderName',
      minWidth: 100,
      title: $t('system.file.uploader'),
    },
    {
      field: 'createTime',
      title: $t('system.file.createTime'),
      width: 170,
    },
    {
      align: 'center',
      cellRender: {
        attrs: {
          nameField: 'name',
          nameTitle: $t('system.file.fileName'),
          onClick: onActionClick,
        },
        name: 'CellOperation',
        options: [
          { code: 'preview', text: $t('system.file.preview') },
          { code: 'download', text: $t('system.file.download') },
          { code: 'copy', text: $t('system.file.copyLink') },
          {
            auth: 'System:File:Delete',
            code: 'delete',
            danger: true,
            text: $t('common.delete'),
          },
        ],
        props: {
          menuCodes: ['copy', 'delete'],
          mode: 'menu',
        },
      },
      field: 'operation',
      fixed: 'right',
      showOverflow: false,
      title: $t('system.file.operation'),
      width: 150,
    },
  ];
}
