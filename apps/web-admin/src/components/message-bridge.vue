<script lang="ts" setup>
import { App } from 'antdv-next';

import { setMessageApi } from '#/utils/message';

const { message } = App.useApp();

setMessageApi(message);
</script>

<template>
  <span class="hidden"></span>
</template>
