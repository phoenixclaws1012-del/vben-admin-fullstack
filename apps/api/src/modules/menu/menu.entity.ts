import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryColumn,
  UpdateDateColumn,
} from 'typeorm';

/**
 * 菜单类型。
 *
 * - `catalog`：目录，只作为分组，不对应页面
 * - `menu`：普通页面菜单
 * - `button`：按钮权限点，不进入侧边栏
 * - `embedded`：内嵌 iframe 页面
 * - `link`：外链，点击后跳转
 */
export type MenuType = 'button' | 'catalog' | 'embedded' | 'link' | 'menu';

/**
 * 系统菜单与权限点。
 *
 * 对应表 `sys_menu`。菜单树既驱动前端侧边栏与路由，也承载按钮级权限码；
 * `meta` 字段保存 `RouteMeta` 中的扩展配置（标题、图标、排序、权限角色等）。
 */
@Entity('sys_menu')
export class MenuEntity {
  /** 权限标识，例如 `System:Menu:Create`；按钮类型必填 */
  @Column({ name: 'auth_code', type: 'varchar', length: 128, nullable: true })
  authCode!: null | string;

  /** 页面组件路径，例如 `/system/menu/list`；目录可为空 */
  @Column({ type: 'varchar', length: 255, nullable: true })
  component!: null | string;

  /** 创建时间 */
  @CreateDateColumn({ name: 'create_time', type: 'timestamptz' })
  createTime!: Date;

  /** 菜单主键；种子数据使用 `1`、`201` 这类可读 ID */
  @PrimaryColumn({ type: 'varchar', length: 64 })
  id!: string;

  /** 路由元信息，结构对应前端 `RouteMeta` */
  @Column({ type: 'jsonb', default: () => "'{}'::jsonb" })
  meta!: Record<string, any>;

  /** 路由名称，全局唯一，对应 Vue Router 的 `name` */
  @Column({ type: 'varchar', length: 64 })
  @Index({ unique: true })
  name!: string;

  /** 路由地址；按钮类型为空 */
  @Column({ type: 'varchar', length: 255, nullable: true })
  path!: null | string;

  /** 上级菜单 ID，顶级菜单为 null */
  @Column({ type: 'varchar', length: 64, nullable: true })
  @Index()
  pid!: null | string;

  /** 目录重定向地址 */
  @Column({ type: 'varchar', length: 255, nullable: true })
  redirect!: null | string;

  /** 排序值（与 `meta.order` 保持同步），越小越靠前 */
  @Column({ type: 'int', default: 0 })
  sort!: number;

  /** 状态：1 启用、0 禁用。禁用菜单不会下发给前端 */
  @Column({ type: 'int', default: 1 })
  status!: number;

  /** 菜单类型，默认普通菜单 */
  @Column({ type: 'varchar', length: 16, default: 'menu' })
  type!: MenuType;

  /** 更新时间 */
  @UpdateDateColumn({ name: 'update_time', type: 'timestamptz' })
  updateTime!: Date;
}
