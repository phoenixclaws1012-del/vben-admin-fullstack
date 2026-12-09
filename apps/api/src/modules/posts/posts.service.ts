import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';

import { firstInt, firstString } from '../../common/query.util';
import { UserEntity } from '../users/user.entity';
import { CreatePostDto } from './dto/create-post.dto';
import { PostListQueryDto } from './dto/post-list-query.dto';
import { UpdatePostDto } from './dto/update-post.dto';
import { PostEntity } from './post.entity';

/**
 * 岗位服务：岗位的增删改查与用户关联校验。
 *
 * 岗位是全局配置，不涉及数据范围；停用岗位不能再分配给用户，
 * 已被用户引用的岗位不允许删除。
 */
@Injectable()
export class PostsService {
  constructor(
    @InjectRepository(PostEntity)
    private readonly repo: Repository<PostEntity>,
    @InjectRepository(UserEntity)
    private readonly userRepo: Repository<UserEntity>,
  ) {}

  /**
   * 判断岗位编码是否已被其他记录占用。
   *
   * @param code 岗位编码
   * @param id 编辑时排除的记录 ID
   */
  async codeExists(code: string, id?: string) {
    const value = String(code ?? '').trim();
    if (!value) return false;
    const found = await this.repo.findOne({ where: { code: value } });
    return !!found && found.id !== id;
  }

  /**
   * 创建岗位。
   *
   * @param body 岗位信息
   */
  async create(body: CreatePostDto) {
    const name = String(body?.name ?? '').trim();
    const code = String(body?.code ?? '').trim();
    if (!name) throw new BadRequestException('岗位名称不能为空');
    if (!code) throw new BadRequestException('岗位编码不能为空');
    if (await this.repo.findOne({ where: { code } })) {
      throw new BadRequestException('岗位编码已存在');
    }
    const saved = await this.repo.save(
      this.repo.create({
        code,
        name,
        sort: Number(body?.sort ?? 0),
        status: Number(body?.status ?? 1),
        remark: body?.remark ?? null,
      }),
    );
    return { ...saved, memberCount: 0 };
  }

  /** 分页查询岗位，附带在岗人数 */
  async list(query: PostListQueryDto) {
    const page = Math.max(1, firstInt(query.page, 1));
    const pageSize = Math.min(200, Math.max(1, firstInt(query.pageSize, 20)));
    const name = firstString(query.name)?.trim();
    const code = firstString(query.code)?.trim();
    const status = firstString(query.status)?.trim();

    const qb = this.repo.createQueryBuilder('post');
    if (name) qb.andWhere('post.name ILIKE :name', { name: `%${name}%` });
    if (code) qb.andWhere('post.code ILIKE :code', { code: `%${code}%` });
    if (status === '0' || status === '1') {
      qb.andWhere('post.status = :status', { status: Number(status) });
    }

    const [items, total] = await qb
      .orderBy('post.sort', 'ASC')
      .addOrderBy('post.create_time', 'ASC')
      .addOrderBy('post.id', 'ASC')
      .skip((page - 1) * pageSize)
      .take(pageSize)
      .getManyAndCount();

    const counts = await this.memberCounts(items.map((item) => item.id));
    return {
      items: items.map((item) => ({
        ...item,
        memberCount: counts.get(item.id) ?? 0,
      })),
      total,
    };
  }

  /** 查询启用岗位，供用户表单下拉使用 */
  async options() {
    const items = await this.repo.find({
      order: { createTime: 'ASC', sort: 'ASC' },
      where: { status: 1 },
    });
    return items.map((item) => ({
      id: item.id,
      code: item.code,
      name: item.name,
    }));
  }

  /**
   * 删除岗位；仍有用户关联时拒绝删除。
   *
   * @param id 岗位 ID
   */
  async remove(id: string) {
    const post = await this.repo.findOne({ where: { id } });
    if (!post) throw new NotFoundException('岗位不存在');
    const used = await this.userRepo
      .createQueryBuilder('user')
      .where('user.post_ids @> CAST(:json AS jsonb)', {
        json: JSON.stringify([id]),
      })
      .getCount();
    if (used > 0) {
      throw new BadRequestException(
        `该岗位仍有 ${used} 个用户在使用，请先调整用户岗位`,
      );
    }
    await this.repo.remove(post);
    return null;
  }

  /**
   * 更新岗位。
   *
   * @param id 岗位 ID
   * @param body 岗位信息
   */
  async update(id: string, body: UpdatePostDto) {
    const post = await this.repo.findOne({ where: { id } });
    if (!post) throw new NotFoundException('岗位不存在');

    if (body?.name !== undefined) {
      const name = String(body.name).trim();
      if (!name) throw new BadRequestException('岗位名称不能为空');
      post.name = name;
    }
    if (body?.code !== undefined) {
      const code = String(body.code).trim();
      if (code !== post.code) {
        // 编码是用户侧的识别标识，创建后不允许改，避免外部对不上
        throw new BadRequestException('岗位编码创建后不可修改');
      }
    }
    if (body?.sort !== undefined) post.sort = Number(body.sort);
    if (body?.status !== undefined) post.status = Number(body.status);
    if (body?.remark !== undefined) post.remark = body.remark || null;

    const saved = await this.repo.save(post);
    const counts = await this.memberCounts([saved.id]);
    return { ...saved, memberCount: counts.get(saved.id) ?? 0 };
  }

  /**
   * 统计各岗位的在岗人数。
   *
   * @param ids 岗位 ID 集合
   */
  private async memberCounts(ids: string[]) {
    const counts = new Map<string, number>();
    if (ids.length === 0) return counts;
    const rows: Array<{ count: number | string; postId: string }> =
      await this.userRepo.query(
        `SELECT t.post_id AS "postId", COUNT(*)::int AS "count"
         FROM "sys_user" u
         CROSS JOIN LATERAL jsonb_array_elements_text(u.post_ids) AS t(post_id)
         WHERE t.post_id = ANY($1::text[])
         GROUP BY t.post_id`,
        [ids],
      );
    for (const row of rows) {
      counts.set(row.postId, Number(row.count));
    }
    return counts;
  }
}
