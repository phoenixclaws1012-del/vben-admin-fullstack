<script lang="ts" setup>
import type { AgentApi } from '#/api/agent';

import { computed, reactive, ref, watch } from 'vue';

import {
  Button,
  Input,
  InputNumber,
  InputPassword,
  message,
  Modal,
  Switch,
  Tag,
} from 'antdv-next';

import { createProvider, getProviderList, updateProvider } from '#/api/agent';

/**
 * 供应商与密钥。
 *
 * 列表只展示掩码；密钥留空表示不修改，填入新值才会覆盖密文。
 */
const props = defineProps<{ open: boolean }>();
const emit = defineEmits<{
  changed: [];
  'update:open': [boolean];
}>();

interface ProviderRow extends AgentApi.Provider {
  apiKey: string;
  saving?: boolean;
}

const visible = computed({
  get: () => props.open,
  set: (value: boolean) => emit('update:open', value),
});

const rows = ref<ProviderRow[]>([]);
const loading = ref(false);
const showCreate = ref(false);
const creating = ref(false);

const createForm = reactive({
  apiKey: '',
  baseUrl: 'https://api.openai.com/v1',
  code: '',
  maxRetries: 1,
  name: '',
  timeoutMs: 20_000,
});

async function load() {
  loading.value = true;
  try {
    const list = await getProviderList();
    rows.value = list.map((item) => ({ ...item, apiKey: '' }));
  } finally {
    loading.value = false;
  }
}

watch(
  () => props.open,
  (value) => {
    if (value) {
      showCreate.value = false;
      void load();
    }
  },
);

function startCreate() {
  Object.assign(createForm, {
    apiKey: '',
    baseUrl: 'https://api.openai.com/v1',
    code: '',
    maxRetries: 1,
    name: '',
    timeoutMs: 20_000,
  });
  showCreate.value = true;
}

async function onCreate() {
  if (!createForm.code.trim() || !createForm.name.trim()) {
    message.warning('请填写编码与名称');
    return;
  }
  creating.value = true;
  try {
    await createProvider({
      apiKey: createForm.apiKey || undefined,
      baseUrl: createForm.baseUrl,
      code: createForm.code.trim(),
      maxRetries: createForm.maxRetries,
      name: createForm.name.trim(),
      timeoutMs: createForm.timeoutMs,
    });
    message.success('供应商已新增');
    showCreate.value = false;
    await load();
    emit('changed');
  } finally {
    creating.value = false;
  }
}

async function onSave(row: ProviderRow) {
  row.saving = true;
  try {
    await updateProvider(row.id, {
      apiKey: row.apiKey || undefined,
      baseUrl: row.baseUrl,
      enabled: row.enabled,
      maxRetries: row.maxRetries,
      timeoutMs: row.timeoutMs,
    });
    row.apiKey = '';
    message.success('已保存');
    await load();
    emit('changed');
  } finally {
    row.saving = false;
  }
}
</script>

<template>
  <Modal
    v-model:open="visible"
    :footer="null"
    :width="860"
    title="供应商与密钥"
  >
    <div class="mb-3 flex items-center justify-between">
      <p class="text-xs text-gray-400">
        密钥使用 AES-GCM 加密入库；列表只显示是否已配置。
      </p>
      <Button type="primary" @click="startCreate">新增供应商</Button>
    </div>

    <div
      v-if="showCreate"
      class="mb-4 space-y-2 rounded border border-blue-200 bg-blue-50/40 p-3"
    >
      <div class="flex gap-2">
        <Input
          v-model:value="createForm.code"
          placeholder="编码，如 my-gateway"
        />
        <Input v-model:value="createForm.name" placeholder="名称" />
      </div>
      <Input
        v-model:value="createForm.baseUrl"
        placeholder="Base URL，如 https://api.openai.com/v1"
      />
      <InputPassword
        v-model:value="createForm.apiKey"
        placeholder="API Key（可稍后填写）"
      />
      <div class="flex items-center gap-2">
        <span class="text-xs text-gray-500">超时 ms</span>
        <InputNumber v-model:value="createForm.timeoutMs" :min="1000" />
        <span class="text-xs text-gray-500">重试</span>
        <InputNumber v-model:value="createForm.maxRetries" :min="0" />
        <div class="flex-1"></div>
        <Button @click="showCreate = false">取消</Button>
        <Button :loading="creating" type="primary" @click="onCreate">
          保存
        </Button>
      </div>
    </div>

    <div
      v-for="row in rows"
      :key="row.id"
      class="mb-3 space-y-2 rounded border p-3"
    >
      <div class="flex items-center gap-2">
        <Tag>{{ row.code }}</Tag>
        <span class="text-sm">{{ row.name }}</span>
        <Tag v-if="row.apiKeyMask" color="green">{{ row.apiKeyMask }}</Tag>
        <div class="flex-1"></div>
        <Switch
          v-model:checked="row.enabled"
          checked-children="启用"
          un-checked-children="停用"
        />
        <Button :loading="row.saving" size="small" @click="onSave(row)">
          保存
        </Button>
      </div>
      <Input v-model:value="row.baseUrl" placeholder="Base URL" />
      <InputPassword
        v-model:value="row.apiKey"
        :placeholder="row.apiKeyMask ? '已配置密钥，留空表示不修改' : 'API Key'"
      />
      <div class="flex items-center gap-2">
        <span class="text-xs text-gray-500">超时 ms</span>
        <InputNumber v-model:value="row.timeoutMs" :min="1000" />
        <span class="text-xs text-gray-500">重试</span>
        <InputNumber v-model:value="row.maxRetries" :min="0" />
      </div>
    </div>

    <p
      v-if="!loading && rows.length === 0"
      class="py-6 text-center text-gray-400"
    >
      还没有供应商，先新增一个。
    </p>
  </Modal>
</template>
