import type { Request } from 'express';

export interface PaginationParams {
  page: number;
  limit: number;
  offset: number;
  sortBy: string;
  sortDir: 'ASC' | 'DESC';
}

export function parsePagination(
  req: Request,
  allowedSortFields: Record<string, string>,
  defaultSortField: string,
  defaultLimit = 20,
  maxLimit = 100,
): PaginationParams {
  const rawPage = Number(req.query.page || 1);
  const rawLimit = Number(req.query.limit || defaultLimit);
  const page = Number.isFinite(rawPage) && rawPage >= 1 ? Math.floor(rawPage) : 1;
  const limit = Number.isFinite(rawLimit) && rawLimit >= 1 ? Math.min(Math.floor(rawLimit), maxLimit) : defaultLimit;
  const offset = (page - 1) * limit;

  const requestedSort = typeof req.query.sort === 'string' ? req.query.sort : '';
  const sortBy = allowedSortFields[requestedSort] ? allowedSortFields[requestedSort] : allowedSortFields[defaultSortField];
  const rawDir = typeof req.query.dir === 'string' ? req.query.dir.toLowerCase() : 'desc';
  const sortDir: 'ASC' | 'DESC' = rawDir === 'asc' ? 'ASC' : 'DESC';

  return { page, limit, offset, sortBy, sortDir };
}

export function buildPaginatedResponse<T>(
  data: T[],
  total: number,
  page: number,
  limit: number,
  basePath: string,
) {
  const totalPages = Math.max(1, Math.ceil(total / limit));
  return {
    data,
    meta: {
      page,
      limit,
      total,
      total_pages: totalPages,
    },
    links: {
      self: `${basePath}?page=${page}&limit=${limit}`,
      next: page < totalPages ? `${basePath}?page=${page + 1}&limit=${limit}` : null,
      prev: page > 1 ? `${basePath}?page=${page - 1}&limit=${limit}` : null,
    },
  };
}
