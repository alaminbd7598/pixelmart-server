import { Router } from "express";
import { ObjectId } from "mongodb";
import { collections } from "../../config/db.js";
import type { Product } from "../../types.js";
import { handle, notFound } from "../../utils/http.js";
import { paginate, readPage } from "../../utils/pagination.js";
import { asString } from "../../utils/text.js";
import { SORTS } from "./product.schema.js";
import { buildPublicFilter, cardStages, detailStages, PUBLIC } from "./product.service.js";

export const productRoutes = Router();

productRoutes.get(
  "/",
  handle(async (req) => {
    const { products } = await collections();
    const sort = SORTS[asString(req.query.sort) as keyof typeof SORTS] ?? SORTS.recent;
    return paginate(
      products,
      [{ $match: await buildPublicFilter(req.query) }],
      readPage(req.query, 9),
      sort,
      cardStages,
    );
  }),
);

/** Values for the filter panel, taken from products that are really on sale. */
productRoutes.get(
  "/facets",
  handle(async () => {
    const { products } = await collections();
    const [facets] = await products
      .aggregate([
        { $match: PUBLIC },
        {
          $group: {
            _id: null,
            fileTypes: { $addToSet: "$fileType" },
            minPrice: { $min: "$effectivePrice" },
            maxPrice: { $max: "$effectivePrice" },
          },
        },
        { $project: { _id: 0, minPrice: 1, maxPrice: 1, fileTypes: { $sortArray: { input: "$fileTypes", sortBy: 1 } } } },
      ])
      .toArray();
    return facets ?? { fileTypes: [], minPrice: 0, maxPrice: 0 };
  }),
);

const section = (sort: Record<string, 1 | -1>, limit: number, match = {}) =>
  handle(async () => {
    const { products } = await collections();
    return products
      .aggregate([
        { $match: { ...PUBLIC, ...match } },
        { $sort: { ...sort, _id: -1 } },
        { $limit: limit },
        ...cardStages,
      ])
      .toArray();
  });

productRoutes.get("/featured", section({ ratingAvg: -1, ratingCount: -1, approvedAt: -1 }, 6));
productRoutes.get("/trending", section({ totalSales: -1, ratingAvg: -1 }, 4, { totalSales: { $gt: 0 } }));
productRoutes.get("/recent", section({ approvedAt: -1 }, 4));

/** Up to three approved products, by id, for the compare page. */
productRoutes.get(
  "/by-ids",
  handle(async (req) => {
    const ids = asString(req.query.ids)
      .split(",")
      .filter((id) => /^[a-f\d]{24}$/i.test(id))
      .slice(0, 3)
      .map((id) => new ObjectId(id));
    const { products } = await collections();
    return products.aggregate([{ $match: { ...PUBLIC, _id: { $in: ids } } }, ...cardStages]).toArray();
  }),
);

productRoutes.get(
  "/:slug",
  handle(async (req) => {
    const { products } = await collections();
    const [product] = await products
      .aggregate<Product>([{ $match: { ...PUBLIC, slug: req.params.slug } }, ...detailStages])
      .toArray();
    if (!product) throw notFound("Product");
    const related = await products
      .aggregate([
        { $match: { ...PUBLIC, categoryId: product.categoryId, _id: { $ne: product._id } } },
        { $sort: { totalSales: -1, _id: -1 } },
        { $limit: 3 },
        ...cardStages,
      ])
      .toArray();
    return { product, related };
  }),
);
