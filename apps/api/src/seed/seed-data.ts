/* 初始化数据：等价于原 backend-mock 的 MOCK_* 数据，落在 PostgreSQL 中 */

/** 菜单种子节点，字段与 MenuEntity 对齐，children 表示子菜单 */
export interface MenuSeedNode {
  /** 菜单 ID */
  id: string;
  /** 上级菜单 ID */
  pid?: null | string;
  /** 路由名称 */
  name: string;
  /** 路由地址 */
  path?: string;
  /** 页面组件路径 */
  component?: string;
  /** 重定向地址 */
  redirect?: string;
  /** 菜单类型 */
  type: 'button' | 'catalog' | 'embedded' | 'link' | 'menu';
  /** 权限标识 */
  authCode?: string;
  /** 状态：1 启用、0 禁用 */
  status?: number;
  /** 路由元信息 */
  meta?: Record<string, any>;
  /** 子菜单 */
  children?: MenuSeedNode[];
}

const buttons = (
  parentId: string,
  prefix: string,
  codes: [string, string, string],
): MenuSeedNode[] => {
  const actions = [
    ['Create', 'common.create'],
    ['Edit', 'common.edit'],
    ['Delete', 'common.delete'],
  ] as const;
  return actions.map(([action, title], index) => ({
    id: `${parentId}0${index + 1}`,
    pid: parentId,
    name: `${prefix}${action}`,
    type: 'button' as const,
    authCode: codes[index],
    status: 1,
    meta: { title },
  }));
};

export const MENU_SEED: MenuSeedNode[] = [
  {
    id: '1',
    name: 'Dashboard',
    path: '/dashboard',
    redirect: '/dashboard/analytics',
    type: 'catalog',
    status: 1,
    meta: {
      icon: 'lucide:layout-dashboard',
      order: -1,
      title: 'page.dashboard.title',
    },
    children: [
      {
        id: '101',
        pid: '1',
        name: 'Analytics',
        path: 'analytics',
        component: '/dashboard/analytics/index',
        type: 'menu',
        status: 1,
        meta: {
          affixTab: true,
          icon: 'lucide:area-chart',
          keepAlive: true,
          title: 'page.dashboard.analytics',
        },
      },
      {
        id: '102',
        pid: '1',
        name: 'Workspace',
        path: 'workspace',
        component: '/dashboard/workspace/index',
        type: 'menu',
        status: 1,
        meta: {
          icon: 'carbon:workspace',
          title: 'page.dashboard.workspace',
        },
      },
    ],
  },
  {
    id: '2',
    name: 'System',
    path: '/system',
    type: 'catalog',
    status: 1,
    meta: {
      badge: 'new',
      badgeType: 'normal',
      badgeVariants: 'primary',
      icon: 'carbon:settings',
      order: 9997,
      title: 'system.title',
    },
    children: [
      {
        id: '220',
        pid: '2',
        name: 'SystemAccess',
        path: '/system/access',
        type: 'catalog',
        status: 1,
        meta: {
          icon: 'mdi:account-key-outline',
          order: 1,
          title: 'system.access.title',
        },
        children: [
          {
            id: '204',
            pid: '220',
            name: 'SystemUser',
            path: '/system/user',
            component: '/system/access/user/list',
            type: 'menu',
            authCode: 'System:User:List',
            status: 1,
            meta: { icon: 'mdi:user', order: 1, title: 'system.user.title' },
            children: [
              ...buttons('204', 'SystemUser', [
                'System:User:Create',
                'System:User:Edit',
                'System:User:Delete',
              ]),
              {
                id: '20404',
                pid: '204',
                name: 'SystemUserResetPwd',
                type: 'button',
                authCode: 'System:User:ResetPwd',
                status: 1,
                meta: { title: 'system.user.resetPassword' },
              },
            ],
          },
          {
            id: '205',
            pid: '220',
            name: 'SystemRole',
            path: '/system/role',
            component: '/system/access/role/list',
            type: 'menu',
            authCode: 'System:Role:List',
            status: 1,
            meta: {
              icon: 'mdi:account-group',
              order: 2,
              title: 'system.role.title',
            },
            children: buttons('205', 'SystemRole', [
              'System:Role:Create',
              'System:Role:Edit',
              'System:Role:Delete',
            ]),
          },
          {
            id: '201',
            pid: '220',
            name: 'SystemMenu',
            path: '/system/menu',
            component: '/system/access/menu/list',
            type: 'menu',
            authCode: 'System:Menu:List',
            status: 1,
            meta: { icon: 'mdi:menu', order: 3, title: 'system.menu.title' },
            children: buttons('201', 'SystemMenu', [
              'System:Menu:Create',
              'System:Menu:Edit',
              'System:Menu:Delete',
            ]),
          },
          {
            id: '202',
            pid: '220',
            name: 'SystemDept',
            path: '/system/dept',
            component: '/system/access/dept/list',
            type: 'menu',
            authCode: 'System:Dept:List',
            status: 1,
            meta: {
              icon: 'charm:organisation',
              order: 4,
              title: 'system.dept.title',
            },
            children: buttons('202', 'SystemDept', [
              'System:Dept:Create',
              'System:Dept:Edit',
              'System:Dept:Delete',
            ]),
          },
          {
            id: '215',
            pid: '220',
            name: 'SystemPost',
            path: '/system/post',
            component: '/system/access/post/list',
            type: 'menu',
            authCode: 'System:Post:List',
            status: 1,
            meta: {
              icon: 'mdi:badge-account-horizontal-outline',
              order: 50,
              title: 'system.post.title',
            },
            children: buttons('215', 'SystemPost', [
              'System:Post:Create',
              'System:Post:Edit',
              'System:Post:Delete',
            ]),
          },
        ],
      },
      {
        id: '221',
        pid: '2',
        name: 'SystemSettings',
        path: '/system/settings',
        type: 'catalog',
        status: 1,
        meta: {
          icon: 'mdi:tune-variant',
          order: 2,
          title: 'system.settings.title',
        },
        children: [
          {
            id: '203',
            pid: '221',
            name: 'SystemDict',
            path: '/system/dict',
            component: '/system/settings/dict/list',
            type: 'menu',
            authCode: 'System:Dict:List',
            status: 1,
            meta: {
              icon: 'mdi:book-cog-outline',
              order: 1,
              title: 'system.dict.title',
            },
            children: buttons('203', 'SystemDict', [
              'System:Dict:Create',
              'System:Dict:Edit',
              'System:Dict:Delete',
            ]),
          },
          {
            id: '206',
            pid: '221',
            name: 'SystemDictData',
            path: '/system/dict/data/:code',
            component: '/system/settings/dict/data',
            type: 'menu',
            authCode: 'System:Dict:Data',
            status: 1,
            meta: {
              activePath: '/system/dict',
              hideInMenu: true,
              order: 2,
              title: 'system.dict.dataTitle',
            },
          },
          {
            id: '216',
            pid: '221',
            name: 'SystemFile',
            path: '/system/file',
            component: '/system/settings/file/list',
            type: 'menu',
            authCode: 'System:File:List',
            status: 1,
            meta: {
              icon: 'mdi:folder-multiple-outline',
              order: 4,
              title: 'system.file.title',
            },
            children: [
              {
                id: '21601',
                pid: '216',
                name: 'SystemFileUpload',
                type: 'button',
                authCode: 'System:File:Upload',
                status: 1,
                meta: { title: 'system.file.upload' },
              },
              {
                id: '21602',
                pid: '216',
                name: 'SystemFileDelete',
                type: 'button',
                authCode: 'System:File:Delete',
                status: 1,
                meta: { title: 'common.delete' },
              },
            ],
          },
          {
            id: '208',
            pid: '221',
            name: 'SystemConfig',
            path: '/system/config',
            component: '/system/settings/config/list',
            type: 'menu',
            authCode: 'System:Config:List',
            status: 1,
            meta: {
              icon: 'mdi:cog-outline',
              order: 3,
              title: 'system.config.title',
            },
            children: [
              {
                id: '20801',
                pid: '208',
                name: 'SystemConfigCreate',
                type: 'button',
                authCode: 'System:Config:Create',
                status: 1,
                meta: { title: 'system.config.create' },
              },
              {
                id: '20802',
                pid: '208',
                name: 'SystemConfigEdit',
                type: 'button',
                authCode: 'System:Config:Edit',
                status: 1,
                meta: { title: 'system.config.edit' },
              },
              {
                id: '20803',
                pid: '208',
                name: 'SystemConfigDelete',
                type: 'button',
                authCode: 'System:Config:Delete',
                status: 1,
                meta: { title: 'system.config.delete' },
              },
              {
                id: '20804',
                pid: '208',
                name: 'SystemConfigSecret',
                type: 'button',
                authCode: 'System:Config:Secret',
                status: 1,
                meta: { title: 'system.config.secret' },
              },
            ],
          },
        ],
      },
      {
        id: '222',
        pid: '2',
        name: 'SystemNotify',
        path: '/system/notify',
        type: 'catalog',
        status: 1,
        meta: {
          icon: 'mdi:bell-ring-outline',
          order: 3,
          title: 'system.notify.title',
        },
        children: [
          {
            id: '212',
            pid: '222',
            name: 'SystemNotice',
            path: '/system/notice',
            component: '/system/notify/notice/list',
            type: 'menu',
            authCode: 'System:Notice:List',
            status: 1,
            meta: {
              icon: 'mdi:bullhorn-outline',
              order: 1,
              title: 'system.notice.title',
            },
            children: [
              {
                id: '21201',
                pid: '212',
                name: 'SystemNoticeCreate',
                type: 'button',
                authCode: 'System:Notice:Create',
                status: 1,
                meta: { title: 'system.notice.create' },
              },
              {
                id: '21202',
                pid: '212',
                name: 'SystemNoticeEdit',
                type: 'button',
                authCode: 'System:Notice:Edit',
                status: 1,
                meta: { title: 'system.notice.edit' },
              },
              {
                id: '21203',
                pid: '212',
                name: 'SystemNoticeDelete',
                type: 'button',
                authCode: 'System:Notice:Delete',
                status: 1,
                meta: { title: 'system.notice.delete' },
              },
              {
                id: '21204',
                pid: '212',
                name: 'SystemNoticePublish',
                type: 'button',
                authCode: 'System:Notice:Publish',
                status: 1,
                meta: { title: 'system.notice.publish' },
              },
            ],
          },
          {
            id: '213',
            pid: '222',
            name: 'SystemJob',
            path: '/system/job',
            component: '/system/notify/job/list',
            type: 'menu',
            authCode: 'System:Job:List',
            status: 1,
            meta: {
              icon: 'mdi:clock-outline',
              order: 2,
              title: 'system.job.title',
            },
            children: [
              {
                id: '21301',
                pid: '213',
                name: 'SystemJobCreate',
                type: 'button',
                authCode: 'System:Job:Create',
                status: 1,
                meta: { title: 'system.job.create' },
              },
              {
                id: '21302',
                pid: '213',
                name: 'SystemJobEdit',
                type: 'button',
                authCode: 'System:Job:Edit',
                status: 1,
                meta: { title: 'system.job.edit' },
              },
              {
                id: '21303',
                pid: '213',
                name: 'SystemJobDelete',
                type: 'button',
                authCode: 'System:Job:Delete',
                status: 1,
                meta: { title: 'system.job.delete' },
              },
              {
                id: '21304',
                pid: '213',
                name: 'SystemJobRun',
                type: 'button',
                authCode: 'System:Job:Run',
                status: 1,
                meta: { title: 'system.job.run' },
              },
            ],
          },
          {
            id: '214',
            pid: '222',
            name: 'SystemTransfer',
            path: '/system/transfer',
            component: '/system/notify/transfer/list',
            type: 'menu',
            authCode: 'System:Transfer:List',
            status: 1,
            meta: {
              icon: 'lucide:arrow-up-down',
              order: 3,
              title: 'system.transfer.title',
            },
            children: [
              {
                id: '21401',
                pid: '214',
                name: 'SystemTransferCreate',
                type: 'button',
                authCode: 'System:Transfer:Create',
                status: 1,
                meta: { title: 'system.transfer.retryFailed' },
              },
            ],
          },
        ],
      },
      {
        id: '223',
        pid: '2',
        name: 'SystemOps',
        path: '/system/ops',
        type: 'catalog',
        status: 1,
        meta: {
          icon: 'mdi:monitor-dashboard',
          order: 4,
          title: 'system.ops.title',
        },
        children: [
          {
            id: '209',
            pid: '223',
            name: 'SystemOnline',
            path: '/system/online',
            component: '/system/ops/online/list',
            type: 'menu',
            authCode: 'System:Online:List',
            status: 1,
            meta: {
              icon: 'mdi:account-multiple-outline',
              order: 1,
              title: 'system.online.title',
            },
            children: [
              {
                id: '20901',
                pid: '209',
                name: 'SystemOnlineForceLogout',
                type: 'button',
                authCode: 'System:Online:ForceLogout',
                status: 1,
                meta: { title: 'system.online.forceLogout' },
              },
            ],
          },
          {
            id: '210',
            pid: '223',
            name: 'SystemMonitor',
            path: '/system/monitor',
            component: '/system/ops/monitor/index',
            type: 'menu',
            authCode: 'System:Monitor:Server',
            status: 1,
            meta: {
              icon: 'mdi:server-outline',
              order: 2,
              title: 'system.monitor.title',
            },
          },
          {
            id: '211',
            pid: '223',
            name: 'SystemCache',
            path: '/system/cache',
            component: '/system/ops/cache/list',
            type: 'menu',
            authCode: 'System:Cache:List',
            status: 1,
            meta: {
              icon: 'mdi:database-outline',
              order: 3,
              title: 'system.cache.title',
            },
            children: [
              {
                id: '21101',
                pid: '211',
                name: 'SystemCacheClear',
                type: 'button',
                authCode: 'System:Cache:Clear',
                status: 1,
                meta: { title: 'system.cache.clear' },
              },
            ],
          },
          {
            id: '207',
            pid: '223',
            name: 'SystemLog',
            path: '/system/log',
            component: '/system/ops/log/list',
            type: 'menu',
            authCode: 'System:Log:List',
            status: 1,
            meta: { icon: 'mdi:history', order: 4, title: 'system.log.title' },
            children: [
              {
                id: '20701',
                pid: '207',
                name: 'SystemLogClear',
                type: 'button',
                authCode: 'System:Log:Delete',
                status: 1,
                meta: { title: 'system.log.clear' },
              },
            ],
          },
        ],
      },
      {
        id: '217',
        name: 'Agent',
        path: '/agent',
        type: 'catalog',
        status: 1,
        meta: {
          icon: 'mdi:robot-outline',
          order: 15,
          title: 'agent.title',
        },
        children: [
          {
            id: '21701',
            pid: '217',
            name: 'AgentWorkspace',
            path: '/agent/workspace',
            component: '/agent/workspace/index',
            type: 'menu',
            authCode: 'Agent:Workspace:Use',
            status: 1,
            meta: {
              icon: 'mdi:robot-outline',
              order: 1,
              title: 'agent.workspace.title',
            },
          },
          {
            id: '218',
            pid: '217',
            name: 'AgentSettings',
            path: '/agent/settings',
            type: 'catalog',
            status: 1,
            meta: {
              icon: 'mdi:robot-happy-outline',
              order: 2,
              title: 'agent.settings.title',
            },
            children: [
              {
                id: '21801',
                pid: '218',
                name: 'AgentDefinition',
                path: '/agent/definition',
                component: '/agent/definition/list',
                type: 'menu',
                authCode: 'Agent:Definition:List',
                status: 1,
                meta: {
                  icon: 'mdi:file-document-outline',
                  order: 1,
                  title: 'agent.definition.title',
                },
                children: [
                  {
                    id: '2180101',
                    pid: '21801',
                    name: 'AgentDefinitionEdit',
                    type: 'button',
                    authCode: 'Agent:Definition:Edit',
                    status: 1,
                    meta: { title: 'agent.definition.edit' },
                  },
                  {
                    id: '2180102',
                    pid: '21801',
                    name: 'AgentDefinitionPublish',
                    type: 'button',
                    authCode: 'Agent:Definition:Publish',
                    status: 1,
                    meta: { title: 'agent.definition.publish' },
                  },
                ],
              },
              {
                id: '21802',
                pid: '218',
                name: 'AgentTool',
                path: '/agent/tool',
                component: '/agent/tool/list',
                type: 'menu',
                authCode: 'Agent:Tool:List',
                status: 1,
                meta: {
                  icon: 'mdi:tools',
                  order: 2,
                  title: 'agent.tool.title',
                },
                children: [
                  {
                    id: '2180201',
                    pid: '21802',
                    name: 'AgentToolEdit',
                    type: 'button',
                    authCode: 'Agent:Tool:Edit',
                    status: 1,
                    meta: { title: 'agent.tool.edit' },
                  },
                ],
              },
              {
                id: '21803',
                pid: '218',
                name: 'AgentMetric',
                path: '/agent/metric',
                component: '/agent/metric/list',
                type: 'menu',
                authCode: 'Agent:Metric:List',
                status: 1,
                meta: {
                  icon: 'mdi:chart-box-outline',
                  order: 3,
                  title: 'agent.metric.title',
                },
                children: [
                  {
                    id: '2180301',
                    pid: '21803',
                    name: 'AgentMetricCreate',
                    type: 'button',
                    authCode: 'Agent:Metric:Create',
                    status: 1,
                    meta: { title: 'agent.metric.create' },
                  },
                  {
                    id: '2180302',
                    pid: '21803',
                    name: 'AgentMetricEdit',
                    type: 'button',
                    authCode: 'Agent:Metric:Edit',
                    status: 1,
                    meta: { title: 'agent.metric.edit' },
                  },
                  {
                    id: '2180303',
                    pid: '21803',
                    name: 'AgentMetricDelete',
                    type: 'button',
                    authCode: 'Agent:Metric:Delete',
                    status: 1,
                    meta: { title: 'agent.metric.delete' },
                  },
                ],
              },
              {
                id: '21804',
                pid: '218',
                name: 'AgentModel',
                path: '/agent/model',
                component: '/agent/model/list',
                type: 'menu',
                authCode: 'Agent:Model:List',
                status: 1,
                meta: {
                  icon: 'mdi:brain',
                  order: 4,
                  title: 'agent.model.title',
                },
                children: [
                  {
                    id: '2180401',
                    pid: '21804',
                    name: 'AgentModelEdit',
                    type: 'button',
                    authCode: 'Agent:Model:Edit',
                    status: 1,
                    meta: { title: 'agent.model.edit' },
                  },
                  {
                    id: '2180402',
                    pid: '21804',
                    name: 'AgentModelCreate',
                    type: 'button',
                    authCode: 'Agent:Model:Create',
                    status: 1,
                    meta: { title: 'agent.model.create' },
                  },
                  {
                    id: '2180403',
                    pid: '21804',
                    name: 'AgentModelDelete',
                    type: 'button',
                    authCode: 'Agent:Model:Delete',
                    status: 1,
                    meta: { title: 'agent.model.delete' },
                  },
                ],
              },
            ],
          },
          {
            id: '219',
            pid: '217',
            name: 'AgentRun',
            path: '/agent/run',
            component: '/agent/run/list',
            type: 'menu',
            authCode: 'Agent:Run:List',
            status: 1,
            meta: {
              icon: 'mdi:transit-connection-variant',
              order: 3,
              title: 'agent.run.title',
            },
          },
        ],
      },
    ],
  },
];

/**
 * 演示部门：总部 → 研发中心（前端组、后端组）、产品设计部。
 *
 * 只保留两级公司结构，够演示「部门树、负责人、本部门及以下」即可。
 */
export const DEPT_SEED = [
  {
    id: '11111111-1111-4111-8111-111111111101',
    pid: null,
    name: '总部',
    sort: 0,
    status: 1,
    remark: '集团总部',
  },
  {
    id: '11111111-1111-4111-8111-111111111102',
    pid: '11111111-1111-4111-8111-111111111101',
    name: '研发中心',
    sort: 1,
    status: 1,
    remark: '产品研发',
  },
  {
    id: '11111111-1111-4111-8111-111111111103',
    pid: '11111111-1111-4111-8111-111111111101',
    name: '产品设计部',
    sort: 2,
    status: 1,
    remark: '产品与设计',
  },
  {
    id: '11111111-1111-4111-8111-111111111106',
    pid: '11111111-1111-4111-8111-111111111102',
    name: '前端组',
    sort: 1,
    status: 1,
    remark: 'Web 前端',
  },
  {
    id: '11111111-1111-4111-8111-111111111107',
    pid: '11111111-1111-4111-8111-111111111102',
    name: '后端组',
    sort: 2,
    status: 1,
    remark: '服务端',
  },
];

/** 岗位种子：固定 UUID，迁移与旧库对齐使用同一批 ID */
export const POST_SEED = [
  {
    id: '22222222-2222-4222-8222-222222222201',
    code: 'architect',
    name: '架构师',
    sort: 1,
    status: 1,
    remark: '负责系统架构与技术选型',
  },
  {
    id: '22222222-2222-4222-8222-222222222202',
    code: 'frontend',
    name: '前端开发',
    sort: 2,
    status: 1,
    remark: '负责 Web 端页面与交互',
  },
  {
    id: '22222222-2222-4222-8222-222222222203',
    code: 'product',
    name: '产品经理',
    sort: 3,
    status: 1,
    remark: '负责需求与产品设计',
  },
  {
    id: '22222222-2222-4222-8222-222222222204',
    code: 'consultant',
    name: '实施顾问',
    sort: 4,
    status: 1,
    remark: '负责交付实施与客户培训',
  },
];

/**
 * 部门负责人种子：部门 ID → 负责人登录账号。
 *
 * 用户 ID 是随机 UUID，所以只能等用户写入后按账号回填。
 * 后端组故意指向已停用的刘洋，用来演示「负责人已停用」。
 */
export const DEPT_LEADER_SEED: Array<[string, string]> = [
  ['11111111-1111-4111-8111-111111111101', 'vben'],
  ['11111111-1111-4111-8111-111111111102', 'admin'],
  ['11111111-1111-4111-8111-111111111103', 'hexin'],
  ['11111111-1111-4111-8111-111111111106', 'jack'],
  ['11111111-1111-4111-8111-111111111107', 'liuyang'],
];

/** Agent 菜单：管理员默认可见，与 1796644000000-AgentMenu 迁移保持一致 */
export const AGENT_ADMIN_MENU_IDS = [
  '217',
  '21701',
  '218',
  '21801',
  '21802',
  '21803',
  '21804',
  '219',
  '2180101',
  '2180201',
  '2180302',
  '2180401',
  '2180402',
];

const LIST_IDS = [
  '1',
  '101',
  '102',
  '2',
  '220',
  '221',
  '222',
  '223',
  '201',
  '202',
  '203',
  '204',
  '205',
  '215',
  '216',
  '206',
  '207',
  '208',
  '209',
  '212',
  '213',
  '214',
  '217',
  '218',
  '21801',
  '21802',
  '21803',
  '21804',
  '219',
];

export const ROLE_SEED = [
  {
    code: 'super',
    name: '超级管理员',
    status: 1,
    remark: '拥有全部菜单与按钮权限',
    permissions: ['*'],
    dataScope: 1,
    deptIds: [],
  },
  {
    code: 'admin',
    name: '管理员',
    status: 1,
    remark: '拥有系统管理查看与编辑权限',
    permissions: [
      ...LIST_IDS,
      '20102',
      '20103',
      '20202',
      '20302',
      '20402',
      '20404',
      '20502',
      '21502',
      '21601',
      '20802',
      '21201',
      '21202',
      '21203',
      '21204',
      '21301',
      '21302',
      '21303',
      '21304',
      '214',
      '21401',
      ...AGENT_ADMIN_MENU_IDS,
    ],
    dataScope: 1,
    deptIds: [],
  },
  {
    code: 'user',
    name: '普通用户',
    status: 1,
    remark: '仅可访问仪表盘',
    permissions: ['1', '101', '102'],
    dataScope: 5,
    deptIds: [],
  },
  {
    code: 'guest',
    name: '访客',
    status: 1,
    remark: '仅可访问工作台',
    permissions: ['1', '102'],
    dataScope: 5,
    deptIds: [],
  },
];

export const USER_SEED = [
  {
    username: 'vben',
    name: 'Vben',
    roles: ['super'],
    postIds: ['22222222-2222-4222-8222-222222222201'],
    homePath: '/dashboard/workspace',
    deptId: '11111111-1111-4111-8111-111111111101',
    gender: 1,
    status: 1,
    remark: '内置超级管理员',
  },
  {
    username: 'admin',
    name: 'Admin',
    roles: ['admin'],
    postIds: ['22222222-2222-4222-8222-222222222201'],
    homePath: '/dashboard/workspace',
    deptId: '11111111-1111-4111-8111-111111111102',
    gender: 1,
    status: 1,
    remark: '系统管理员',
  },
  {
    username: 'jack',
    name: 'Jack',
    roles: ['user'],
    postIds: ['22222222-2222-4222-8222-222222222202'],
    homePath: '/dashboard/analytics',
    deptId: '11111111-1111-4111-8111-111111111106',
    gender: 1,
    status: 1,
    remark: '普通用户',
  },
];

/**
 * 演示用户：只留两个，一个正常、一个停用，用来演示状态与「负责人已停用」。
 */
export const DEMO_USER_SEED = [
  {
    username: 'hexin',
    name: '何欣',
    gender: 0,
    roles: ['user'],
    postIds: ['22222222-2222-4222-8222-222222222203'],
    homePath: '/dashboard/workspace',
    deptId: '11111111-1111-4111-8111-111111111103',
    status: 1,
    remark: '产品设计部负责人',
  },
  {
    username: 'liuyang',
    name: '刘洋',
    gender: 1,
    roles: ['user'],
    postIds: ['22222222-2222-4222-8222-222222222204'],
    homePath: '/dashboard/workspace',
    deptId: '11111111-1111-4111-8111-111111111107',
    status: 0,
    remark: '已停用示例（后端组负责人）',
  },
];

export const DICT_SEED = [
  {
    name: '用户性别',
    code: 'user_gender',
    status: 1,
    remark: '用户性别字典',
    data: [
      { label: '男', value: '1', sort: 1, status: 1, color: null },
      { label: '女', value: '2', sort: 2, status: 1, color: null },
      { label: '未知', value: '0', sort: 3, status: 1, color: null },
    ],
  },
  {
    name: '通用状态',
    code: 'common_status',
    status: 1,
    remark: '启用/禁用',
    data: [
      { label: '启用', value: '1', sort: 1, status: 1, color: 'success' },
      { label: '禁用', value: '0', sort: 2, status: 1, color: 'error' },
    ],
  },
  {
    name: '是否',
    code: 'yes_no',
    status: 1,
    remark: '是否选项',
    data: [
      { label: '是', value: '1', sort: 1, status: 1, color: null },
      { label: '否', value: '0', sort: 2, status: 1, color: null },
    ],
  },
];

export const TIME_ZONE_OPTIONS = [
  { offset: -5, timezone: 'America/New_York' },
  { offset: 0, timezone: 'Europe/London' },
  { offset: 8, timezone: 'Asia/Shanghai' },
  { offset: 9, timezone: 'Asia/Tokyo' },
  { offset: 9, timezone: 'Asia/Seoul' },
];

/**
 * 通知公告演示数据：全员已读、全员未读、部门范围与草稿各一条。
 */
export const NOTICE_SEED = [
  {
    id: '22222222-2222-4222-8222-222222222201',
    title: '系统升级维护通知',
    type: 1,
    status: 1,
    content:
      '<p>本周六 22:00 - 23:00 进行数据库小版本升级，期间后台只读，请提前保存工作内容。</p><p>升级完成后会通过站内信通知，无需重复刷新页面。</p>',
    deptId: null,
    includeChild: false,
    publisherId: null,
    publisherName: 'Vben',
    publishedAt: '2026-12-07T09:00:00+08:00',
    remark: '升级窗口 1 小时',
  },
  {
    id: '22222222-2222-4222-8222-222222222202',
    title: '信息安全月度提醒',
    type: 2,
    status: 1,
    content:
      '<p>请勿在聊天工具中传输账号密码与数据库连接串；离职人员权限由部门负责人两周内回收。</p><ul><li>密码至少 12 位，含大小写与符号</li><li>生产环境连接串仅限运维组持有</li><li>权限回收需在两个工作日内完成</li></ul>',
    deptId: null,
    includeChild: false,
    publisherId: null,
    publisherName: 'Vben',
    publishedAt: '2026-12-06T10:30:00+08:00',
    remark: null,
  },
  {
    id: '22222222-2222-4222-8222-222222222203',
    title: '研发中心周会安排',
    type: 1,
    status: 1,
    content:
      '<p>研发中心及各小组每周一 10:00 在<strong>三层会议室</strong>同步迭代进度，负责人提前准备阻塞项。</p>',
    deptId: '11111111-1111-4111-8111-111111111102',
    includeChild: true,
    publisherId: null,
    publisherName: 'Admin',
    publishedAt: '2026-12-05T16:00:00+08:00',
    remark: '含前端组、后端组',
  },
  {
    id: '22222222-2222-4222-8222-222222222204',
    title: '版本发布计划（草稿）',
    type: 2,
    status: 0,
    content: '<p>整理 12 月版本范围与发布时间，确认后发布。</p>',
    deptId: null,
    includeChild: false,
    publisherId: null,
    publisherName: null,
    publishedAt: null,
    remark: '草稿示例',
  },
];

/** 通知已读演示：vben 已读第一条，第二条保持未读 */
export const NOTICE_READ_SEED = [
  {
    noticeId: '22222222-2222-4222-8222-222222222201',
    username: 'vben',
  },
];

/**
 * 定时任务演示数据：一个启用、两个停用，处理器全部在白名单内。
 */
export const JOB_SEED = [
  {
    id: '33333333-3333-4333-8333-333333333301',
    name: '空闲会话巡检',
    handler: 'sessionCleanup',
    cron: '*/30 * * * *',
    retryInterval: 60,
    retryTimes: 1,
    status: 1,
    remark: '每 30 分钟清理超过空闲超时的会话，失败重试 1 次',
  },
  {
    id: '33333333-3333-4333-8333-333333333302',
    name: '每日清理登录失败计数',
    handler: 'loginFailClear',
    cron: '0 3 * * *',
    status: 0,
    remark: '每天凌晨 3 点清理登录失败计数',
  },
  {
    id: '33333333-3333-4333-8333-333333333303',
    name: '整点刷新菜单缓存',
    handler: 'menuCacheRefresh',
    cron: '0 * * * *',
    status: 0,
    remark: '每小时刷新一次菜单缓存，默认停用',
  },
];

/**
 * 导入导出任务演示数据：覆盖成功、部分成功、失败与错误文件。
 */
export const TRANSFER_TASK_SEED = [
  {
    id: '44444444-4444-4444-8444-444444444401',
    kind: 'import',
    module: 'user',
    fileName: 'users-1208.csv',
    total: 12,
    success: 11,
    failed: 1,
    status: 'partial',
    message: '成功 11 条，失败 1 条',
    errorFile:
      '\uFEFF行号,账号,错误原因,原始数据\r\n13,zhangsan,部门不存在：测试中心,"{""登录账号"":""zhangsan"",""姓名"":""张三""}"\r\n',
    operatorId: null,
    operatorName: '叶明',
    createTime: new Date('2026-12-08T09:20:00+08:00'),
  },
  {
    id: '44444444-4444-4444-8444-444444444402',
    kind: 'export',
    module: 'operationLog',
    fileName: 'operation-logs.csv',
    total: 86,
    success: 86,
    failed: 0,
    status: 'success',
    message: '导出 86 条',
    errorFile: null,
    operatorId: null,
    operatorName: '叶明',
    createTime: new Date('2026-12-08T09:12:00+08:00'),
  },
  {
    id: '44444444-4444-4444-8444-444444444403',
    kind: 'import',
    module: 'dict',
    fileName: 'dict-data.csv',
    total: 8,
    success: 8,
    failed: 0,
    status: 'success',
    message: '成功 8 条，失败 0 条',
    errorFile: null,
    operatorId: null,
    operatorName: '叶明',
    createTime: new Date('2026-12-08T08:55:00+08:00'),
  },
  {
    id: '44444444-4444-4444-8444-444444444404',
    kind: 'export',
    module: 'user',
    fileName: 'users.csv',
    total: 24,
    success: 24,
    failed: 0,
    status: 'success',
    message: '导出 24 条',
    errorFile: null,
    operatorId: null,
    operatorName: '叶明',
    createTime: new Date('2026-12-08T08:40:00+08:00'),
  },
];
