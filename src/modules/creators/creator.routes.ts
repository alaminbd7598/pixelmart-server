import { Router } from "express";
import type { Document } from "mongodb";
import { collections } from "../../config/db.js";
import { handle, notFound, toObjectId } from "../../utils/http.js";
import { paginate, readPage } from "../../utils/pagination.js";
import { cardStages, PUBLIC } from "../products/product.service.js";

export const creatorRoutes = Router();

/** Public fields only: no email or phone. */
const creatorStages: Document[] = [
  {
    $lookup: {
      from: "products",
      localField: "_id",
      foreignField: "sellerId",
      pipeline: [
        { $match: PUBLIC },
        {
          $group: {
            _id: null,
            productCount: { $sum: 1 },
            totalSales: { $sum: "$totalSales" },
            ratingSum: { $sum: { $multiply: ["$ratingAvg", "$ratingCount"] } },
            ratingCount: { $sum: "$ratingCount" },
          },
        },
      ],
      as: "stats",
    },
  },
  { $set: { stats: { $first: "$stats" } } },
  {
    $project: {
      name: { $ifNull: ["$storeName", "$name"] },
      image: 1,
      bio: { $cond: [{ $gt: ["$bio", ""] }, "$bio", { $ifNull: ["$storeDescription", ""] }] },
      website: 1,
      createdAt: 1,
      productCount: { $ifNull: ["$stats.productCount", 0] },
      totalSales: { $ifNull: ["$stats.totalSales", 0] },
      ratingCount: { $ifNull: ["$stats.ratingCount", 0] },
      ratingAvg: {
        $cond: [
          { $gt: ["$stats.ratingCount", 0] },
          { $round: [{ $divide: ["$stats.ratingSum", "$stats.ratingCount"] }, 1] },
          0,
        ],
      },
    },
  },
];

creatorRoutes.get(
  "/featured",
  handle(async () => {
    const { users } = await collections();
    return users
      .aggregate([
        { $match: { role: "seller", status: "active" } },
        ...creatorStages,
        { $match: { productCount: { $gt: 0 } } },
        { $sort: { totalSales: -1, productCount: -1, _id: 1 } },
        { $limit: 4 },
      ])
      .toArray();
  }),
);

creatorRoutes.get(
  "/:id",
  handle(async (req) => {
    const sellerId = toObjectId(req.params.id, "Creator");
    const { users, products } = await collections();
    const [creator] = await users
      .aggregate([{ $match: { _id: sellerId, role: "seller", status: "active" } }, ...creatorStages])
      .toArray();
    if (!creator) throw notFound("Creator");
    return {
      creator,
      products: await paginate(
        products,
        [{ $match: { ...PUBLIC, sellerId } }],
        readPage(req.query, 9),
        { totalSales: -1 },
        cardStages,
      ),
    };
  }),
);
