import { Controller, Get, Query } from '@nestjs/common';

import { firstInt, firstString, parsePaging } from '../../common/query.util';

interface TableRow {
  id: number;
  imageUrl: string;
  open: boolean;
  status: 'error' | 'success' | 'warning';
  productName: string;
  price: string;
  currency: string;
  quantity: number;
  available: boolean;
  category: string;
  releaseDate: string;
  rating: number;
  description: string;
  weight: number;
  color: string;
  inProduction: boolean;
  tags: string[];
}

const STATUSES: TableRow['status'][] = ['success', 'error', 'warning'];
const CATEGORIES = ['电子产品', '办公用品', '家居', '户外', '服饰'];
const COLORS = ['红色', '蓝色', '绿色', '黑色', '白色'];
const TAGS = ['热销', '新品', '促销', '限量', '经典'];

const TABLE_DATA: TableRow[] = Array.from({ length: 100 }, (_, index) => ({
  id: index + 1,
  imageUrl: `https://picsum.photos/seed/vben-${index + 1}/64`,
  open: index % 3 !== 0,
  status: STATUSES[index % STATUSES.length],
  productName: `商品 ${index + 1}`,
  price: (99 + index * 13.5).toFixed(2),
  currency: 'CNY',
  quantity: 1 + ((index * 7) % 100),
  available: index % 5 !== 0,
  category: CATEGORIES[index % CATEGORIES.length],
  releaseDate: new Date(2024, index % 12, (index % 27) + 1).toISOString(),
  rating: Number((1 + ((index * 0.37) % 4)).toFixed(1)),
  description: `这是第 ${index + 1} 个演示商品`,
  weight: Number((0.1 + (index % 20) * 0.45).toFixed(2)),
  color: COLORS[index % COLORS.length],
  inProduction: index % 4 !== 0,
  tags: [TAGS[index % TAGS.length], TAGS[(index + 2) % TAGS.length]],
}));

@Controller('table')
export class TableController {
  @Get('list')
  list(@Query() query: Record<string, any>) {
    const { page, pageSize } = parsePaging(query.page, query.pageSize, 10, 100);
    const rows = [...TABLE_DATA];
    const sortBy = firstString(query.sortBy);
    const sortOrder = firstString(query.sortOrder);
    if (sortBy && sortBy in rows[0]) {
      const key = sortBy as keyof TableRow;
      rows.sort((a, b) => {
        const av = a[key] as any;
        const bv = b[key] as any;
        const result =
          typeof av === 'number' && typeof bv === 'number'
            ? av - bv
            : String(av).localeCompare(String(bv), undefined, {
                numeric: true,
              });
        return sortOrder === 'desc' ? -result : result;
      });
    }
    const offset = (page - 1) * pageSize;
    return {
      code: 0,
      data: { items: rows.slice(offset, offset + pageSize), total: rows.length },
      error: null,
      message: 'ok',
    };
  }
}
