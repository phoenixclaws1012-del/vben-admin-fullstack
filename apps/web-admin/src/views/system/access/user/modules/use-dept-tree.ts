import type { SystemDeptApi } from '#/api';

import { onMounted, ref, watch } from 'vue';

import { getDeptList } from '#/api';

/**
 * 左侧部门树的状态与加载。
 *
 * 树只用于筛选列表：选中部门后把 ID 交给 `onSelect`，由页面决定如何查询。
 *
 * @param onSelect 选中部门后的回调，参数为部门 ID（空串表示全部）
 */
export function useDeptTree(onSelect: (deptId: string) => void) {
  const deptList = ref<SystemDeptApi.SystemDept[]>([]);
  const inputSearchValue = ref('');

  async function loadDeptList() {
    try {
      const res = await getDeptList();
      deptList.value = res;
    } catch (error) {
      console.error('Failed to load department list:', error);
    }
  }

  /** 树节点选中：兼容 FlattenedItem 与裸 ID 两种返回 */
  function selectDept(node: unknown) {
    const item = Array.isArray(node) ? node[0] : node;
    const record = item as { id?: unknown; value?: { id?: unknown } };
    const id =
      item && typeof item === 'object' ? (record.id ?? record.value?.id) : item;
    onSelect(id === undefined || id === null ? '' : String(id));
  }

  /** 按名称过滤；清空搜索时重新拉全量 */
  function searchDept(value: string) {
    if (!value) {
      void loadDeptList();
      return;
    }
    deptList.value = deptList.value.filter((dept) =>
      dept.name.toLowerCase().includes(value.toLowerCase()),
    );
  }

  onMounted(() => {
    void loadDeptList();
  });

  watch(inputSearchValue, (value) => {
    searchDept(value);
  });

  return {
    deptList,
    inputSearchValue,
    loadDeptList,
    selectDept,
  };
}
