/** CPU 指标 */
export interface MonitorCpu {
  /** 核心数 */
  cores: number;
  /** 型号 */
  model: string;
  /** 1 分钟负载 */
  load1: number;
  /** 5 分钟负载 */
  load5: number;
  /** 15 分钟负载 */
  load15: number;
  /** CPU 使用率（0-100） */
  usagePercent: number;
  /** 当前 Node 进程 CPU 使用率（0-100） */
  processPercent: number;
}

/** 内存指标，单位字节 */
export interface MonitorMemory {
  /** 物理内存总量 */
  total: number;
  /** 空闲内存 */
  free: number;
  /** 已用内存 */
  used: number;
  /** 使用率（0-100） */
  usagePercent: number;
  /** 进程常驻内存 */
  processRss: number;
  /** 堆已用 */
  heapUsed: number;
  /** 堆总量 */
  heapTotal: number;
  /** 堆外内存 */
  external: number;
}

/** 磁盘指标，单位字节 */
export interface MonitorDisk {
  /** 统计路径 */
  path: string;
  /** 总量 */
  total: number;
  /** 可用 */
  free: number;
  /** 已用 */
  used: number;
  /** 使用率（0-100） */
  usagePercent: number;
}

/** Node 运行信息 */
export interface MonitorNode {
  /** Node 版本 */
  version: string;
  /** 平台 */
  platform: string;
  /** 架构 */
  arch: string;
  /** 进程 ID */
  pid: number;
  /** 系统运行时长（秒） */
  uptime: number;
  /** 进程运行时长（秒） */
  processUptime: number;
  /** 运行环境 */
  env: string;
}

/** 数据库连通性 */
export interface MonitorDatabase {
  /** 是否连通 */
  connected: boolean;
  /** 查询耗时毫秒 */
  latencyMs: number;
  /** 当前连接数 */
  connections: number;
  /** 失败原因 */
  error?: string;
}

/** Redis 连通性 */
export interface MonitorRedis {
  /** 是否连通 */
  connected: boolean;
  /** PING 耗时毫秒 */
  latencyMs: number;
  /** 版本 */
  version: string;
  /** 已用内存，Redis 原始可读格式 */
  usedMemory: string;
  /** 键数量 */
  keys: number;
  /** 客户端数 */
  clients: number;
  /** 命中率（0-100） */
  hitRate: number;
  /** 失败原因 */
  error?: string;
}

/** CSV 计算线程池指标 */
export interface MonitorCsvWorker {
  /** 是否有可用线程池 */
  enabled: boolean;
  /** 配置的线程数 */
  poolSize: number;
  /** 正在执行的线程数 */
  active: number;
  /** 空闲线程数 */
  idle: number;
  /** 排队任务数 */
  queued: number;
  /** 已完成任务数 */
  completed: number;
  /** 失败任务数 */
  failed: number;
  /** 超时任务数 */
  timedOut: number;
  /** 回退主线程次数 */
  fallback: number;
}

/** 服务监控快照 */
export interface ServerMonitor {
  cpu: MonitorCpu;
  memory: MonitorMemory;
  disk: MonitorDisk;
  node: MonitorNode;
  database: MonitorDatabase;
  redis: MonitorRedis;
  csvWorker: MonitorCsvWorker;
  /** 采集时间 */
  collectedAt: string;
}

/** 监控采样点，用于最近趋势展示 */
export interface MonitorSample {
  /** 采集时间 */
  collectedAt: string;
  /** 数据库连通 */
  databaseConnected: boolean;
  /** 数据库查询延迟毫秒 */
  databaseLatencyMs: number;
  /** 磁盘使用率（0-100） */
  diskPercent: number;
  /** 内存使用率（0-100） */
  memoryPercent: number;
  /** 进程 CPU 使用率（0-100） */
  processPercent: number;
  /** Redis 连通 */
  redisConnected: boolean;
  /** Redis PING 延迟毫秒 */
  redisLatencyMs: number;
  /** CPU 使用率（0-100） */
  cpuPercent: number;
}
