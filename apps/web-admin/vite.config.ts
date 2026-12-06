import { createRequire } from 'node:module';
import path from 'node:path';

import { defineConfig } from '@vben/vite-config';

const require = createRequire(import.meta.url);
// 工作区包的 peer 依赖会产生不同的 vue-router 软链，统一指向应用侧实例
const vueRouterRoot = path.dirname(require.resolve('vue-router/package.json'));

export default defineConfig(async () => {
  return {
    application: {},
    vite: {
      resolve: {
        alias: {
          'vue-router': vueRouterRoot,
        },
        dedupe: ['vue', 'vue-router', 'pinia'],
      },
      server: {
        proxy: {
          '/api': {
            changeOrigin: true,
            // NestJS 后端地址
            target: 'http://localhost:5320',
            ws: true,
          },
        },
      },
    },
  };
});
