/** 业务模块编码到中文名的映射，用于日志与分布图展示 */
const MODULE_LABELS: Record<string, string> = {
  auth: '认证登录',
  cache: '缓存管理',
  config: '参数配置',
  dashboard: '仪表盘',
  dept: '部门管理',
  dict: '字典管理',
  job: '定时任务',
  log: '日志管理',
  loginLog: '登录日志',
  menu: '菜单管理',
  monitor: '服务监控',
  notice: '通知公告',
  online: '在线用户',
  operationLog: '操作日志',
  profile: '个人中心',
  role: '角色管理',
  setting: '系统设置',
  transfer: '导入导出',
  user: '用户管理',
};

/** 操作动作编码到中文名的映射 */
const ACTION_LABELS: Record<string, string> = {
  clear: '清空',
  create: '新增',
  delete: '删除',
  export: '导出',
  forceLogout: '强制下线',
  import: '导入',
  publish: '发布',
  resetPassword: '重置密码',
  update: '修改',
  withdraw: '撤回',
};

/**
 * 模块编码转中文名，未知编码原样返回。
 *
 * @param module 模块编码
 */
function moduleLabel(module: string): string {
  return MODULE_LABELS[module] ?? module;
}

/**
 * 操作动作转中文名，未知动作原样返回。
 *
 * @param action 动作编码
 */
function actionLabel(action: string): string {
  return ACTION_LABELS[action] ?? action;
}

export { actionLabel, moduleLabel };
