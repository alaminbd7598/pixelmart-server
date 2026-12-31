import type { Document, ObjectId } from "mongodb";
import { collections } from "../../config/db.js";
import { round2 } from "../../utils/text.js";

/** The average is stored on the product, so lists can sort and filter by rating. */
export async function refreshRating(productId: ObjectId) {
  const { reviews, products } = await collections();
  const [summary] = await reviews
    .aggregate([
      { $match: { productId, status: "visible" } },
      { $group: { _id: null, average: { $avg: "$rating" }, count: { $sum: 1 } } },
    ])
    .toArray();
  await products.updateOne(
    { _id: productId },
    { $set: { ratingAvg: round2(summary?.average ?? 0), ratingCount: summary?.count ?? 0 } },
  );
}

/** Adds the reviewer and the product to each review. */
export const reviewStages: Document[] = [
  {
    $lookup: {
      from: "users",
      localField: "buyerId",
      foreignField: "_id",
      pipeline: [{ $project: { name: 1, image: 1 } }],
      as: "reviewer",
    },
  },
  {
    $lookup: {
      from: "products",
      localField: "productId",
      foreignField: "_id",
      pipeline: [{ $project: { name: 1, slug: 1, thumbnail: 1, status: 1 } }],
      as: "product",
    },
  },
  { $set: { reviewer: { $first: "$reviewer" }, product: { $first: "$product" } } },
  { $project: { orderId: 0 } },
];
