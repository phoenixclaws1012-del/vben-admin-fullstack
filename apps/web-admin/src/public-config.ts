import { updatePreferences } from '@vben/preferences';

import { getPublicConfigs } from '#/api/system/config';

/**
 * 应用后台公开参数。
 *
 * 只处理必须由服务端统一下发的安全/界面开关；失败时静默回退本地偏好，
 * 不阻塞登录与首屏渲染。
 */
export async function initPublicConfig() {
  try {
    const config = await getPublicConfigs();
    // 水印是全局安全开关，后台开启后必须覆盖本地偏好
    if (config['ui.watermark.enabled'] === true) {
      updatePreferences({ app: { watermark: true } });
    }
  } catch {
    // 公开参数失败不影响主流程，保持本地偏好
  }
}
