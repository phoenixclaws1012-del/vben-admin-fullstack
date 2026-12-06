/**
 * 统一密码策略。
 *
 * 创建用户、管理员重置密码、用户自行修改密码都使用同一套规则，
 * 避免“创建时可以用弱密码、改密时才校验”的不一致。
 */
export const PASSWORD_MIN_LENGTH = 8;

/** 至少 8 位，且至少包含一个字母和一个数字 */
export const PASSWORD_PATTERN = /^(?=.*[A-Za-z])(?=.*\d).{8,}$/;

/** 密码强度不足时的统一提示 */
export const PASSWORD_POLICY_MESSAGE = '密码至少 8 位，且需同时包含字母和数字';
