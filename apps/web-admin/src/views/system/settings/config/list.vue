<script lang="ts" setup>
import type { VxeTableGridOptions } from '#/adapter/vxe-table';
import type { SystemConfigApi } from '#/api';

import { Page, useVbenModal } from '@vben/common-ui';
import { Plus } from '@vben/icons';

import { Button, Modal, Tag } from 'antdv-next';

import { useVbenVxeGrid, VbenTableAction } from '#/adapter/vxe-table';
import { deleteConfig, getConfigList, getConfigSecret } from '#/api';
import TableToolbar from '#/components/table-toolbar.vue';
import { $t } from '#/locales';
import { message } from '#/utils/message';

import {
  CATEGORY_OPTIONS,
  useConfigColumns,
  useConfigGridFormSchema,
} from './data';
import Form from './modules/form.vue';
import Logs from './modules/logs.vue';

const [FormModal, formModalApi] = useVbenModal({
  connectedComponent: Form,
  destroyOnClose: true,
});

const [LogsModal, logsModalApi] = useVbenModal({
  connectedComponent: Logs,
  destroyOnClose: true,
});

const [Grid, gridApi] = useVbenVxeGrid({
  formOptions: {
    schema: useConfigGridFormSchema(),
    submitOnChange: true,
  },
  gridOptions: {
    columns: useConfigColumns(),
    height: 'auto',
    keepSource: true,
    proxyConfig: {
      ajax: {
        query: async ({ page }, formValues) => {
          return await getConfigList({
            page: page.currentPage,
            pageSize: page.pageSize,
            ...formValues,
          });
        },
      },
    },
    rowConfig: {
      keyField: 'id',
    },
    toolbarConfig: {
      custom: true,
      export: false,
      refresh: true,
      search: true,
      zoom: true,
    },
  } as VxeTableGridOptions<SystemConfigApi.Config>,
});

function onCreate() {
  formModalApi.setData(null).open();
}

function onLogs(row: SystemConfigApi.Config) {
  logsModalApi.setData(row).open();
}

function onEdit(row: SystemConfigApi.Config) {
  formModalApi.setData(row).open();
}

function getCategoryLabel(category: string) {
  return (
    CATEGORY_OPTIONS.find((item) => item.value === category)?.label ?? category
  );
}

async function onViewSecret(row: SystemConfigApi.Config) {
  const result = await getConfigSecret(row.id);
  Modal.info({
    content: result.configValue,
    title: row.configKey,
  });
}

function onDelete(row: SystemConfigApi.Config) {
  Modal.confirm({
    content: $t('system.config.deleteConfirm', [row.configKey]),
    onOk: async () => {
      await deleteConfig(row.id);
      message.success($t('ui.actionMessage.deleteSuccess', [row.configKey]));
      gridApi.query();
    },
    title: $t('ui.actionTitle.delete', [$t('system.config.name')]),
  });
}

function refreshGrid() {
  gridApi.query();
}
</script>

<template>
  <Page auto-content-height>
    <FormModal @success="refreshGrid" />
    <LogsModal />
    <Grid :table-title="$t('system.config.list')">
      <template #toolbar-tools>
        <TableToolbar>
          <template #buttons>
            <Button
              v-access:code="'System:Config:Create'"
              type="primary"
              @click="onCreate"
            >
              <Plus class="size-5" />
              {{ $t('ui.actionTitle.create', [$t('system.config.name')]) }}
            </Button>
          </template>
        </TableToolbar>
      </template>

      <template #value="{ row }">
        <Tag v-if="row.isSecret" :color="row.hasValue ? 'green' : 'default'">
          {{
            row.hasValue
              ? $t('system.config.configured')
              : $t('system.config.notConfigured')
          }}
        </Tag>
        <Tag
          v-else-if="row.valueType === 'boolean'"
          :color="row.configValue === 'true' ? 'green' : 'default'"
        >
          {{
            row.configValue === 'true'
              ? $t('common.enabled')
              : $t('common.disabled')
          }}
        </Tag>
        <span v-else class="line-clamp-1" :title="row.configValue">
          {{ row.configValue }}
        </span>
      </template>

      <template #category="{ row }">
        {{ getCategoryLabel(row.category) }}
      </template>

      <template #isPublic="{ row }">
        <Tag :color="row.isPublic ? 'blue' : 'default'">
          {{
            row.isPublic
              ? $t('system.config.isPublicYes')
              : $t('system.config.isPublicNo')
          }}
        </Tag>
      </template>

      <template #action="{ row }">
        <VbenTableAction
          :actions="[
            {
              text: $t('common.edit'),
              icon: 'lucide:edit',
              auth: ['System:Config:Edit'],
              onClick: () => onEdit(row),
            },
            {
              text: $t('system.config.changeLog'),
              icon: 'lucide:history',
              onClick: () => onLogs(row),
            },
          ]"
          :dropdown-actions="[
            {
              text: $t('system.config.viewSecret'),
              icon: 'lucide:eye',
              auth: ['System:Config:Secret'],
              ifShow: row.isSecret && row.hasValue,
              onClick: () => onViewSecret(row),
            },
            {
              text: $t('common.delete'),
              icon: 'lucide:trash-2',
              danger: true,
              auth: ['System:Config:Delete'],
              ifShow: !row.isBuiltin,
              onClick: () => onDelete(row),
            },
          ]"
          align="center"
        />
      </template>
    </Grid>
  </Page>
</template>
