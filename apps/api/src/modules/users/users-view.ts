import type { UserEntity } from './entities/user.entity';

/** 用户列表项：对外输出结构，已剔除密码等敏感字段 */
export interface UserListItem {
  id: string;
  username: string;
  name: string;
  gender: number;
  status: number;
  deptId: null | string;
  deptName: null | string;
  remark: null | string;
  roles: string[];
  roleNames: string[];
  postIds: string[];
  postNames: string[];
  homePath: string;
  mustChangePassword: boolean;
  createTime: Date;
}

/**
 * 转换为列表返回结构。
 *
 * 名称映射缺省时直接回退 ID / 编码，保证单个用户也能安全返回。
 *
 * @param user 用户实体
 * @param deptMap 部门 ID 到名称的映射
 * @param roleMap 角色编码到名称的映射
 * @param postMap 岗位 ID 到名称的映射
 */
export function toUserListItem(
  user: UserEntity,
  deptMap?: Map<string, string>,
  roleMap?: Map<string, string>,
  postMap?: Map<string, string>,
): UserListItem {
  const roleCodes = user.roles ?? [];
  const postIds = user.postIds ?? [];
  return {
    id: user.id,
    username: user.username,
    name: user.name,
    gender: user.gender,
    status: user.status,
    deptId: user.deptId,
    deptName: user.deptId ? (deptMap?.get(user.deptId) ?? null) : null,
    remark: user.remark,
    roles: roleCodes,
    roleNames: roleCodes.map((code) => roleMap?.get(code) ?? code),
    postIds,
    postNames: postIds.map((id) => postMap?.get(id) ?? id),
    homePath: user.homePath,
    mustChangePassword: user.mustChangePassword,
    createTime: user.createTime,
  };
}
