import { MigrationInterface, QueryRunner } from 'typeorm';

import { sanitizeRichText } from '../../common/rich-text.util';

/**
 * 历史公告正文清洗。
 *
 * 富文本正文改为 `v-html` 渲染后，清洗上线前写入的数据可能带脚本或事件属性，
 * 这里按白名单重写一遍。纯文本正文清洗后内容不变。
 */
export class SanitizeNoticeContent1796556800000 implements MigrationInterface {
  name = 'SanitizeNoticeContent1796556800000';

  public async down(_queryRunner: QueryRunner): Promise<void> {
    // 清洗不可逆，回滚时保留清洗后的内容
  }

  public async up(queryRunner: QueryRunner): Promise<void> {
    const rows: Array<{ content: null | string; id: string }> =
      await queryRunner.query(`SELECT "id", "content" FROM "sys_notice"`);
    for (const row of rows) {
      const content = sanitizeRichText(row.content ?? '');
      if (content !== row.content) {
        await queryRunner.query(
          `UPDATE "sys_notice" SET "content" = $1 WHERE "id" = $2`,
          [content, row.id],
        );
      }
    }
  }
}
