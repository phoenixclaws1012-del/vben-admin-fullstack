/**
 * Agent 管理页的弹窗 / 抽屉尺寸档位。
 *
 * 之前各页面随手写 560 / 680 / 780px，同类弹窗宽度不一致。
 * 统一三档：表单类用小、列表详情用中、含 JSON 或左右分栏用大；
 * 每档都带视口上限，窄屏不横向溢出。
 */
export const MODAL_WIDTH = {
  /** 单列短表单、二次确认 */
  sm: 'w-[480px] max-w-[92vw]',
  /** 常规表单、详情 */
  md: 'w-[640px] max-w-[92vw]',
  /** 双列表单、含 JSON 预览 */
  lg: 'w-[820px] max-w-[94vw]',
} as const;

export const DRAWER_WIDTH = {
  /** 单据详情 */
  md: 'w-[720px] max-w-[96vw]',
  /** 链路、文档详情等需要横向空间的内容 */
  lg: 'w-[900px] max-w-[96vw]',
} as const;

/** 表格内容区统一的滚动高度，避免各页高度不一致 */
export const TABLE_HEIGHT = 'auto';
