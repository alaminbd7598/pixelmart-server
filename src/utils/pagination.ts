import type { Collection, Document } from "mongodb";

export interface Page<T> {
  items: T[];
  meta: { total: number; page: number; totalPages: number; pageSize: number };
}

export function readPage(query: Record<string, unknown>, defaultSize = 10, maxSize = 48) {
  const page = Math.max(1, Math.floor(Number(query.page)) || 1);
  const pageSize = Math.min(maxSize, Math.max(1, Math.floor(Number(query.limit)) || defaultSize));
  return { page, pageSize };
}

/**
 * Runs the shared stages once and splits them into the requested page and the total count,
 * so search, filters and sorting always describe the same result set.
 */
export async function paginate<T>(
  collection: Collection<any>,
  stages: Document[],
  { page, pageSize }: { page: number; pageSize: number },
  sort: Record<string, 1 | -1>,
  afterStages: Document[] = [],
): Promise<Page<T>> {
  const [result] = await collection
    .aggregate([
      ...stages,
      {
        $facet: {
          items: [
            { $sort: { ...sort, _id: -1 } },
            { $skip: (page - 1) * pageSize },
            { $limit: pageSize },
            ...afterStages,
          ],
          count: [{ $count: "total" }],
        },
      },
    ])
    .toArray();
  const total: number = result?.count[0]?.total ?? 0;
  return {
    items: (result?.items ?? []) as T[],
    meta: { total, page, pageSize, totalPages: Math.max(1, Math.ceil(total / pageSize)) },
  };
}
