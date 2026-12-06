import type { Status } from './common';

/**
 * 菜单与路由元信息契约。
 */

/** 菜单类型集合 */
export const MENU_TYPES = [
  'catalog',
  'menu',
  'embedded',
  'link',
  'button',
] as const;

/** 菜单类型 */
export type MenuType = (typeof MENU_TYPES)[number];

/** 徽标颜色集合 */
export const BADGE_VARIANTS = [
  'default',
  'destructive',
  'primary',
  'success',
  'warning',
] as const;

/** 徽标类型集合 */
export const BADGE_TYPES = ['dot', 'normal'] as const;

/** 路由元信息 */
export interface MenuMeta {
  /** 激活时显示的图标 */
  activeIcon?: string;
  /** 作为路由时，需要激活的菜单路径 */
  activePath?: string;
  /** 固定在标签栏 */
  affixTab?: boolean;
  /** 在标签栏固定的顺序 */
  affixTabOrder?: number;
  /** 徽标内容 */
  badge?: string;
  /** 徽标类型 */
  badgeType?: (typeof BADGE_TYPES)[number];
  /** 徽标颜色 */
  badgeVariants?: (typeof BADGE_VARIANTS)[number];
  /** 面包屑使用激活路径 */
  breadcrumbUseActivePath?: boolean;
  /** 页面 DOM 缓存 */
  domCached?: boolean;
  /** 完整路径作为 key */
  fullPathKey?: boolean;
  /** 在菜单中隐藏下级 */
  hideChildrenInMenu?: boolean;
  /** 在面包屑中隐藏 */
  hideInBreadcrumb?: boolean;
  /** 在菜单中隐藏 */
  hideInMenu?: boolean;
  /** 在标签栏中隐藏 */
  hideInTab?: boolean;
  /** 菜单图标 */
  icon?: string;
  /** 内嵌 iframe 的 URL */
  iframeSrc?: string;
  /** 是否缓存页面 */
  keepAlive?: boolean;
  /** 外链页面 URL */
  link?: string;
  /** 同一个路由最大打开的标签数 */
  maxNumOfOpenTab?: number;
  /** 无需基础布局 */
  noBasicLayout?: boolean;
  /** 是否在新窗口打开 */
  openInNewWindow?: boolean;
  /** 菜单排序 */
  order?: number;
  /** 额外的路由参数 */
  query?: Record<string, unknown>;
  /** 菜单标题 */
  title?: string;
  /** 额外字段 */
  [key: string]: unknown;
}

/** 系统菜单 */
export interface SystemMenu {
  /** 菜单 ID */
  id: string;
  /** 上级菜单 ID */
  pid: null | string;
  /** 路由名称 */
  name: string;
  /** 路由地址 */
  path: null | string;
  /** 页面组件路径 */
  component: null | string;
  /** 重定向地址 */
  redirect: null | string;
  /** 菜单类型 */
  type: MenuType;
  /** 权限标识 */
  authCode: null | string;
  /** 状态 */
  status: Status;
  /** 排序值 */
  sort: number;
  /** 路由元信息 */
  meta: MenuMeta;
  /** 创建时间，ISO 字符串 */
  createTime: string;
  /** 更新时间，ISO 字符串 */
  updateTime: string;
  /** 子菜单 */
  children?: SystemMenu[];
}

/** 创建菜单入参 */
export interface CreateMenuInput {
  pid?: null | string;
  name: string;
  path?: null | string;
  component?: null | string;
  redirect?: null | string;
  type: MenuType;
  authCode?: null | string;
  status?: Status;
  sort?: number;
  meta?: MenuMeta;
}

/** 更新菜单入参 */
export type UpdateMenuInput = Partial<CreateMenuInput>;
