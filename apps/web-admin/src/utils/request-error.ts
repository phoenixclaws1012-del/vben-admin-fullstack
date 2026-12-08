/**
 * 判断错误是否已经由请求拦截器提示过。
 *
 * 带 HTTP 响应的错误统一由 `errorMessageResponseInterceptor` 弹一次
 * 可读提示；业务层再弹 `error.message` 会重复，且 axios 默认文案
 * （Request failed with status code xxx）没有信息量。
 *
 * @param error 捕获到的异常
 */
export function isHandledHttpError(error: unknown) {
  const status = (error as { response?: { status?: number } })?.response
    ?.status;
  return typeof status === 'number';
}
