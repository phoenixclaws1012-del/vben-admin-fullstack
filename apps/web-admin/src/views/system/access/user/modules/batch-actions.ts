import type { VNode } from 'vue';

import type { SystemUserApi } from '#/api';

import { h } from 'vue';

import { Modal } from 'antdv-next';

import {
  batchDeleteUsers,
  batchUpdateUserStatus,
  getUserLeaderDeptImpacts,
} from '#/api';
import { $t } from '#/locales';
import { message } from '#/utils/message';

/**
 * 用户列表的批量操作编排。
 *
 * 选中集合由页面维护，这里只负责确认弹窗、调用接口和结果提示；
 * 操作完成后统一回调 `refresh` 刷新列表并清空选中。
 */
export interface BatchActionOptions {
  /** 读取当前选中用户 ID */
  getIds: () => string[];
  /** 打开批量调整部门弹窗 */
  openBatchDept: (payload: { ids: string[] }) => void;
  /** 打开批量调整岗位弹窗 */
  openBatchPosts: (payload: { ids: string[] }) => void;
  /** 操作成功后刷新列表 */
  refresh: () => void;
}

/**
 * 组装批量操作中的负责人影响提示。
 *
 * 只做提示与确认，不做拦截：停用允许继续，删除仍由后端硬拦截。
 *
 * @param intro 引导语
 * @param impacts 受影响用户及其负责部门
 * @returns 可直接用于 Modal.confirm 的内容
 */
function renderLeaderImpacts(
  intro: [string, string],
  impacts: SystemUserApi.UserLeaderDeptImpact[],
) {
  const shown = impacts.slice(0, 8);
  const rest = impacts.length - shown.length;
  return h('div', [
    h('p', { style: 'margin:0' }, intro[0]),
    h('p', { style: 'margin:8px 0 0' }, intro[1]),
    h(
      'ul',
      { style: 'margin:8px 0 0;padding-left:18px;line-height:1.7' },
      shown.map((item) =>
        h('li', `${item.userName}：${item.deptNames.join('、')}`),
      ),
    ),
    rest > 0
      ? h(
          'p',
          { style: 'margin:6px 0 0;color:#999' },
          $t('system.user.leaderImpactMore', [String(rest)]),
        )
      : null,
  ]);
}

/**
 * 查询选中用户中担任部门负责人的部分，失败时降级为不影响流程。
 *
 * @param ids 选中的用户 ID
 */
async function getLeaderImpacts(ids: string[]) {
  return getUserLeaderDeptImpacts(ids).catch(() => []);
}

/**
 * 批量结果提示：全成功走轻提示，有失败则弹窗列出前 10 条原因。
 *
 * @param result 后端批量结果
 * @param action 动作名，用于标题
 */
function showBatchResult(
  result: SystemUserApi.BatchUserResult,
  action: string,
) {
  if (result.failed === 0) {
    message.success(`${action}成功 ${result.success} 个用户`);
    return;
  }
  const details = result.errors
    .slice(0, 10)
    .map((item) => `· ${item.message}`)
    .join('\n');
  Modal.warning({
    content: `成功 ${result.success} 个，失败 ${result.failed} 个。\n${details}`,
    title: `${action}结果`,
  });
}

/** 弹窗确认：取消时 reject，页面据此中止操作 */
function confirmBatch(title: string, content: string | VNode, danger = false) {
  return new Promise((resolve, reject) => {
    Modal.confirm({
      content,
      okButtonProps: { danger },
      onCancel: () => reject(new Error('已取消')),
      onOk: () => resolve(true),
      title,
    });
  });
}

/**
 * 批量操作的组合式入口。
 *
 * @param options 页面提供的选中读取、弹窗打开与刷新回调
 */
export function useBatchActions(options: BatchActionOptions) {
  /** 未选中时提示并返回 null */
  function requireIds() {
    const ids = options.getIds();
    if (ids.length === 0) {
      message.warning($t('system.user.batchNoSelection'));
      return null;
    }
    return ids;
  }

  async function onBatchStatus(status: 0 | 1) {
    const ids = requireIds();
    if (!ids) return;
    const action = status === 1 ? '批量启用' : '批量禁用';
    const impacts = status === 0 ? await getLeaderImpacts(ids) : [];
    await confirmBatch(
      impacts.length > 0 && status === 0
        ? $t('system.user.leaderImpactBatchTitle')
        : action,
      impacts.length > 0
        ? renderLeaderImpacts(
            [
              `确定${action}选中的 ${ids.length} 个用户吗？`,
              $t('system.user.leaderImpactDisableIntro'),
            ],
            impacts,
          )
        : `确定${action}选中的 ${ids.length} 个用户吗？`,
      status === 0,
    );
    const result = await batchUpdateUserStatus(ids, status);
    showBatchResult(result, action);
    options.refresh();
  }

  async function onBatchDelete() {
    const ids = requireIds();
    if (!ids) return;
    const impacts = await getLeaderImpacts(ids);
    await confirmBatch(
      $t('system.user.batchDelete'),
      impacts.length > 0
        ? renderLeaderImpacts(
            [
              `确定删除选中的 ${ids.length} 个用户吗？此操作不可恢复。`,
              $t('system.user.leaderImpactDeleteIntro'),
            ],
            impacts,
          )
        : `确定删除选中的 ${ids.length} 个用户吗？此操作不可恢复。`,
      true,
    );
    const result = await batchDeleteUsers(ids);
    showBatchResult(result, '批量删除');
    options.refresh();
  }

  async function onBatchDept() {
    const ids = requireIds();
    if (!ids) return;
    const impacts = await getLeaderImpacts(ids);
    if (impacts.length > 0) {
      try {
        await confirmBatch(
          $t('system.user.leaderImpactBatchTitle'),
          renderLeaderImpacts(
            [
              `确定调整选中的 ${ids.length} 个用户吗？`,
              $t('system.user.leaderImpactDeptIntro'),
            ],
            impacts,
          ),
        );
      } catch {
        return;
      }
    }
    options.openBatchDept({ ids });
  }

  function onBatchPosts() {
    const ids = requireIds();
    if (!ids) return;
    options.openBatchPosts({ ids });
  }

  const batchMenu = {
    items: [
      { key: 'dept', label: $t('system.user.batchDept') },
      { key: 'posts', label: $t('system.user.batchPosts') },
      { key: 'enable', label: $t('system.user.batchEnable') },
      { key: 'disable', label: $t('system.user.batchDisable') },
      { danger: true, key: 'delete', label: $t('system.user.batchDelete') },
    ],
    onClick: ({ key }: { key: string }) => {
      if (key === 'delete') void onBatchDelete();
      else if (key === 'dept') void onBatchDept();
      else if (key === 'posts') onBatchPosts();
      else void onBatchStatus(key === 'enable' ? 1 : 0);
    },
  };

  return {
    batchMenu,
    onBatchDelete,
    onBatchDept,
    onBatchPosts,
    onBatchStatus,
  };
}
