/**
 * 提取业务异常中的可读原因。
 *
 * 批量操作与导入都按行捕获异常，需要把 Nest 异常里的响应体展开成
 * 单行文案；无法识别时回退到原有默认说明。
 *
 * @param error 捕获到的异常
 * @param fallback 兜底文案
 */
export function errorMessage(error: unknown, fallback = '导入失败'): string {
  if (error && typeof error === 'object') {
    const response = (error as { getResponse?: () => unknown }).getResponse;
    if (typeof response === 'function') {
      const body = response.call(error);
      if (typeof body === 'string') return body;
      if (body && typeof body === 'object' && 'message' in body) {
        const message = body.message;
        if (Array.isArray(message)) return message.join('；');
        if (typeof message === 'string') return message;
      }
    }
    if ('message' in error && typeof error.message === 'string') {
      return error.message;
    }
  }
  return fallback;
}
