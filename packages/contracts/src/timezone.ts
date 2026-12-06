/**
 * 时区契约。
 */

/** 时区选项 */
export interface TimezoneOption {
  /** 展示文本 */
  label: string;
  /** IANA 时区名 */
  value: string;
}

/** 设置时区入参 */
export interface SetTimezoneInput {
  /** IANA 时区名 */
  timezone: string;
}
