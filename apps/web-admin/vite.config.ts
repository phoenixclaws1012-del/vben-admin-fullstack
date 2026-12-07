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
            // NestJS 后端地址；后端默认只监听 127.0.0.1，避免 localhost 解析到 ::1
            target: 'http://127.0.0.1:5320',
            ws: true,
          },
          // 头像等上传文件由后端静态目录提供
          '/uploads': {
            changeOrigin: true,
            target: 'http://127.0.0.1:5320',
          },
        },
      },
    },
  };
});
