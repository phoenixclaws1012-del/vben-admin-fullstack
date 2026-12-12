import type { Ref } from 'vue';

import type { BaseFormComponentType, FormValues } from '@vben-core/form-ui';

import type { VxeGridApi } from './api';
import type { VxeGridProps } from './types';

/**
 * 对外的表格实例类型：`VxeGridApi` + `useStore`。
 *
 * 单独成文件，`api.ts` 与 `types.ts` 之间保持单向依赖
 * （`extended-api → api → types`、`extended-api → types`），
 * 避免 `types ↔ api` 的类型循环。
 */
export type ExtendedVxeGridApi<
  D extends Record<string, any> = any,
  F extends BaseFormComponentType = BaseFormComponentType,
  P extends Record<string, any> = Record<string, never>,
  TFormValues extends FormValues = FormValues,
  TSubmitValues extends FormValues = TFormValues,
> = VxeGridApi<D, F, P, TFormValues, TSubmitValues> & {
  useStore: <S = NoInfer<VxeGridProps<D, F, P, TFormValues, TSubmitValues>>>(
    selector?: (
      state: NoInfer<VxeGridProps<D, F, P, TFormValues, TSubmitValues>>,
    ) => S,
  ) => Readonly<Ref<S>>;
};
