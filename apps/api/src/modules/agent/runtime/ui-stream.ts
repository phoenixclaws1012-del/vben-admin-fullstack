import type { UIMessageChunk, UIMessageStreamWriter } from 'ai';

import type { AgentUIMessage } from './agent-runtime.service';

/** 落库用的消息 part，这里只产出文本与工具两类 */
type MessagePart = AgentUIMessage['parts'][number];

/**
 * UI Message 胶水层。
 *
 * 运行时只产出「文本增量 / 工具入参 / 工具结果」三种事实，
 * 由这里翻译成 useChat 认的 UI Message chunks，并同步拼出要落库的 parts。
 * 换前端聊天库时只需要改这一个文件。
 */
export class AgentUiStream {
  /** 已产出的 parts，结束时落库 */
  private readonly parts: MessagePart[] = [];

  /** 当前文本块 id，空表示没有正在输出的文本 */
  private textId: null | string = null;

  /** 文本块序号，一次运行内自增 */
  private textSeq = 0;

  constructor(
    private readonly writer: UIMessageStreamWriter<AgentUIMessage>,
    private readonly messageId: string,
  ) {}

  /** 结束当前文本块 */
  endText(): void {
    if (!this.textId) return;
    this.write({ id: this.textId, type: 'text-end' });
    this.textId = null;
  }

  /**
   * 业务态错误：一条给组件渲染，一条让 useChat 进入 error。
   *
   * @param code 错误码
   * @param message 文案
   */
  error(
    code: 'NO_DATA' | 'PERMISSION_DENIED' | 'UNAVAILABLE',
    message: string,
  ): void {
    this.write({ data: { code, message }, type: 'data-error' });
    this.write({ errorText: message, type: 'error' });
  }

  /**
   * 收尾：补 finish 帧与用量元信息。
   *
   * @param finishReason 结束原因
   * @param metadata 消息元信息
   */
  finish(
    finishReason: 'error' | 'stop',
    metadata: AgentUIMessage['metadata'],
  ): void {
    this.endText();
    this.write({ finishReason, messageMetadata: metadata, type: 'finish' });
  }

  /** 拼出落库用的助手消息 */
  message(): AgentUIMessage {
    return {
      id: this.messageId,
      parts: [...this.parts],
      role: 'assistant',
    };
  }

  /** 开流，告诉客户端消息 id */
  start(): void {
    this.write({ messageId: this.messageId, type: 'start' });
  }

  /**
   * 输出一段文本增量。
   *
   * @param delta 增量文本
   */
  text(delta: string): void {
    if (!delta) return;
    if (!this.textId) {
      this.textSeq += 1;
      this.textId = `${this.messageId}-t${this.textSeq}`;
      this.write({ id: this.textId, type: 'text-start' });
      this.parts.push({ text: '', type: 'text' });
    }
    this.write({ delta, id: this.textId, type: 'text-delta' });
    const tail = this.parts.at(-1);
    if (tail?.type === 'text') {
      tail.text += delta;
    }
  }

  /**
   * 工具执行失败。
   *
   * @param toolCallId 调用 id
   * @param errorText 错误文案
   */
  toolError(toolCallId: string, errorText: string): void {
    this.write({ errorText, toolCallId, type: 'tool-output-error' });
    const part = this.findToolPart(toolCallId);
    if (part) {
      part.state = 'output-error';
      (part as { errorText?: string }).errorText = errorText;
    }
  }

  /**
   * 工具开始：先声明调用，再给完整入参。
   *
   * @param toolCallId 调用 id
   * @param toolName 工具名
   * @param input 入参
   */
  toolInput(toolCallId: string, toolName: string, input: unknown): void {
    this.endText();
    this.write({ toolCallId, toolName, type: 'tool-input-start' });
    this.write({
      input,
      toolCallId,
      toolName,
      type: 'tool-input-available',
    });
    this.parts.push({
      input,
      state: 'input-available',
      toolCallId,
      toolName,
      type: `tool-${toolName}`,
    } as unknown as MessagePart);
  }

  /**
   * 工具成功返回。
   *
   * @param toolCallId 调用 id
   * @param output 返回值
   */
  toolOutput(toolCallId: string, output: unknown): void {
    this.write({ output, toolCallId, type: 'tool-output-available' });
    const part = this.findToolPart(toolCallId);
    if (part) {
      part.state = 'output-available';
      (part as { output?: unknown }).output = output;
    }
  }

  /**
   * 查找工具 part，工具按调用 id 匹配。
   *
   * @param toolCallId 调用 id
   */
  private findToolPart(toolCallId: string) {
    for (let index = this.parts.length - 1; index >= 0; index -= 1) {
      const part = this.parts[index] as { state?: string; toolCallId?: string };
      if (part && 'toolCallId' in part && part.toolCallId === toolCallId) {
        return part as { state: string; toolCallId: string };
      }
    }
    return undefined;
  }

  /** 写一个 chunk，类型由 useChat 协议约束 */
  private write(chunk: UIMessageChunk): void {
    this.writer.write(chunk as Parameters<typeof this.writer.write>[0]);
  }
}
