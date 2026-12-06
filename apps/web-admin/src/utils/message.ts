import { message as staticMessage } from 'antdv-next';

type MessageApi = Pick<
  typeof staticMessage,
  'error' | 'info' | 'loading' | 'success' | 'warning'
>;

let messageApi: MessageApi | null = null;

function getApi(): MessageApi {
  return messageApi ?? staticMessage;
}

/**
 * 由 App 内部的 MessageBridge 注入带上下文的 message 实例。
 *
 * antd 的静态 message 在拿不到 holder 时会直接丢弃提示；
 * 统一走 App.useApp() 的实例，保证拦截器和业务代码里的提示都能显示。
 */
export function setMessageApi(api: MessageApi) {
  messageApi = api;
}

/** 带 App 上下文的 message，API 与 antdv-next 的 message 静态方法一致。 */
export const message = {
  error: (content: Parameters<MessageApi['error']>[0]) =>
    getApi().error(content),
  info: (content: Parameters<MessageApi['info']>[0]) => getApi().info(content),
  loading: (content: Parameters<MessageApi['loading']>[0]) =>
    getApi().loading(content),
  success: (content: Parameters<MessageApi['success']>[0]) =>
    getApi().success(content),
  warning: (content: Parameters<MessageApi['warning']>[0]) =>
    getApi().warning(content),
};
