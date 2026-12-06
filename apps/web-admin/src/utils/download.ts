/**
 * 触发浏览器下载 Blob。
 *
 * 部分浏览器要求 a 标签挂在 document 上才会触发下载；
 * 延迟释放 object URL，避免下载刚发起就被取消。
 *
 * @param blob 文件内容
 * @param filename 下载文件名
 */
export function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
