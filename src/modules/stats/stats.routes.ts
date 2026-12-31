import { Router } from "express";
import type { Document } from "mongodb";
import { collections } from "../../config/db.js";
import { currentUser, verifyAdmin, verifyBuyer, verifySeller } from "../../middleware/auth.js";
import { handle } from "../../utils/http.js";
import { readPage } from "../../utils/pagination.js";
import { round2 } from "../../utils/text.js";
import { PUBLIC } from "../products/product.service.js";

const MONTHS = 6;
const monthOf = (field: string) => ({ $dateToString: { format: "%Y-%m", date: field } });

function firstMonth() {
  const now = new Date();
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - (MONTHS - 1), 1));
}

/** Months without activity are real zeros, so the chart always shows the last six months. */
function fillMonths<K extends string>(rows: Document[], keys: K[]) {
  const start = firstMonth();
  return Array.from({ length: MONTHS }, (_, index) => {
    const date = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + index, 1));
    const month = date.toISOString().slice(0, 7);
    const row = rows.find((item) => item._id === month);
    const values = Object.fromEntries(keys.map((key) => [key, round2(row?.[key] ?? 0)]));
    return { month, ...values } as { month: string } & Record<K, number>;
  });
}

export const statsRoutes = Router();

/** Real totals for the home page. */
statsRoutes.get(
  "/public",
  handle(async () => {
    const { products, users, orders } = await collections();
    const [productCount, creators, sold] = await Promise.all([
      products.countDocuments(PUBLIC),
      users.countDocuments({ role: "seller", status: "active" }),
      orders
        .aggregate([
          { $match: { status: "completed" } },
          { $group: { _id: null, total: { $sum: { $size: "$items" } } } },
        ])
        .toArray(),
    ]);
    return { products: productCount, creators, downloadsSold: sold[0]?.total ?? 0 };
  }),
);

statsRoutes.get(
  "/buyer",
  verifyBuyer,
  handle(async (req) => {
    const buyerId = currentUser(req)._id;
    const { orders, reviews } = await collections();
    const [[summary], totalReviews, recentPurchases, recentDownloads] = await Promise.all([
      orders
        .aggregate([
          { $match: { buyerId, status: "completed" } },
          {
            $group: {
              _id: null,
              purchases: { $sum: 1 },
              spent: { $sum: "$total" },
              downloads: { $sum: { $size: "$items" } },
            },
          },
        ])
        .toArray(),
      reviews.countDocuments({ buyerId }),
      orders
        .find({ buyerId, status: "completed" })
        .sort({ paidAt: -1 })
        .limit(5)
        .project({ orderNo: 1, paidAt: 1, total: 1, "items.name": 1, "items.thumbnail": 1 })
        .toArray(),
      orders
        .aggregate([
          { $match: { buyerId, status: "completed" } },
          { $unwind: "$items" },
          { $match: { "items.lastDownloadedAt": { $ne: null } } },
          { $sort: { "items.lastDownloadedAt": -1 } },
          { $limit: 5 },
          {
            $project: {
              _id: 0,
              productId: "$items.productId",
              name: "$items.name",
              thumbnail: "$items.thumbnail",
              lastDownloadedAt: "$items.lastDownloadedAt",
            },
          },
        ])
        .toArray(),
    ]);
    return {
      totalPurchases: summary?.purchases ?? 0,
      totalSpent: round2(summary?.spent ?? 0),
      downloadable: summary?.downloads ?? 0,
      totalReviews,
      recentPurchases,
      recentDownloads,
    };
  }),
);

statsRoutes.get(
  "/seller",
  verifySeller,
  handle(async (req) => {
    const sellerId = currentUser(req)._id;
    const { products, orders } = await collections();
    const paidItems: Document[] = [
      { $match: { status: "completed", "items.sellerId": sellerId } },
      { $unwind: "$items" },
      { $match: { "items.sellerId": sellerId } },
    ];
    const [[catalogue], [sales], monthly, bestSellers] = await Promise.all([
      products
        .aggregate([
          { $match: { sellerId, status: { $ne: "deleted" } } },
          {
            $group: {
              _id: null,
              total: { $sum: 1 },
              approved: { $sum: { $cond: [{ $eq: ["$status", "approved"] }, 1, 0] } },
              pending: { $sum: { $cond: [{ $eq: ["$status", "pending"] }, 1, 0] } },
              rejected: { $sum: { $cond: [{ $eq: ["$status", "rejected"] }, 1, 0] } },
              ratingSum: { $sum: { $multiply: ["$ratingAvg", "$ratingCount"] } },
              ratingCount: { $sum: "$ratingCount" },
            },
          },
        ])
        .toArray(),
      orders
        .aggregate([
          ...paidItems,
          {
            $group: {
              _id: null,
              count: { $sum: 1 },
              gross: { $sum: "$items.price" },
              commission: { $sum: "$items.commission" },
              net: { $sum: "$items.net" },
            },
          },
        ])
        .toArray(),
      orders
        .aggregate([
          ...paidItems,
          { $match: { paidAt: { $gte: firstMonth() } } },
          {
            $group: {
              _id: monthOf("$paidAt"),
              sales: { $sum: 1 },
              gross: { $sum: "$items.price" },
              net: { $sum: "$items.net" },
            },
          },
        ])
        .toArray(),
      orders
        .aggregate([
          ...paidItems,
          {
            $group: {
              _id: "$items.productId",
              name: { $last: "$items.name" },
              thumbnail: { $last: "$items.thumbnail" },
              sales: { $sum: 1 },
              net: { $sum: "$items.net" },
            },
          },
          { $sort: { sales: -1, net: -1 } },
          { $limit: 5 },
          { $set: { net: { $round: ["$net", 2] } } },
        ])
        .toArray(),
    ]);
    return {
      products: {
        total: catalogue?.total ?? 0,
        approved: catalogue?.approved ?? 0,
        pending: catalogue?.pending ?? 0,
        rejected: catalogue?.rejected ?? 0,
      },
      averageRating: catalogue?.ratingCount
        ? round2(catalogue.ratingSum / catalogue.ratingCount)
        : 0,
      ratingCount: catalogue?.ratingCount ?? 0,
      totalSales: sales?.count ?? 0,
      gross: round2(sales?.gross ?? 0),
      commission: round2(sales?.commission ?? 0),
      net: round2(sales?.net ?? 0),
      monthly: fillMonths(monthly, ["sales", "gross", "net"]),
      bestSellers,
    };
  }),
);

/** Each row is one sold item. Used by both the Sales and the Earnings page. */
statsRoutes.get(
  "/seller/sales",
  verifySeller,
  handle(async (req) => {
    const sellerId = currentUser(req)._id;
    const { orders } = await collections();
    const { page, pageSize } = readPage(req.query);
    const [result] = await orders
      .aggregate([
        { $match: { status: "completed", "items.sellerId": sellerId } },
        { $unwind: "$items" },
        { $match: { "items.sellerId": sellerId } },
        {
          $facet: {
            items: [
              { $sort: { paidAt: -1, _id: -1, "items.productId": 1 } },
              { $skip: (page - 1) * pageSize },
              { $limit: pageSize },
              {
                $project: {
                  _id: { $concat: ["$orderNo", "-", { $toString: "$items.productId" }] },
                  orderNo: 1,
                  paidAt: 1,
                  product: "$items.name",
                  thumbnail: "$items.thumbnail",
                  quantity: "$items.quantity",
                  gross: "$items.price",
                  commission: "$items.commission",
                  net: "$items.net",
                },
              },
            ],
            totals: [
              {
                $group: {
                  _id: null,
                  total: { $sum: 1 },
                  gross: { $sum: "$items.price" },
                  commission: { $sum: "$items.commission" },
                  net: { $sum: "$items.net" },
                },
              },
            ],
          },
        },
      ])
      .toArray();
    const totals = result?.totals[0];
    const total: number = totals?.total ?? 0;
    return {
      items: result?.items ?? [],
      meta: { total, page, pageSize, totalPages: Math.max(1, Math.ceil(total / pageSize)) },
      totals: {
        gross: round2(totals?.gross ?? 0),
        commission: round2(totals?.commission ?? 0),
        net: round2(totals?.net ?? 0),
      },
    };
  }),
);

statsRoutes.get(
  "/admin",
  verifyAdmin,
  handle(async () => {
    const { users, products, orders, sellerApplications } = await collections();
    const [roles, statuses, totalOrders, [revenue], monthly, signups, categories, applications] =
      await Promise.all([
        users.aggregate([{ $group: { _id: "$role", count: { $sum: 1 } } }]).toArray(),
        products
          .aggregate([
            { $match: { status: { $ne: "deleted" } } },
            { $group: { _id: "$status", count: { $sum: 1 } } },
          ])
          .toArray(),
        orders.countDocuments(),
        orders
          .aggregate([
            { $match: { status: "completed" } },
            {
              $group: {
                _id: null,
                gross: { $sum: "$total" },
                commission: { $sum: { $sum: "$items.commission" } },
                count: { $sum: 1 },
              },
            },
          ])
          .toArray(),
        orders
          .aggregate([
            { $match: { status: "completed", paidAt: { $gte: firstMonth() } } },
            {
              $group: {
                _id: monthOf("$paidAt"),
                sales: { $sum: { $size: "$items" } },
                revenue: { $sum: "$total" },
              },
            },
          ])
          .toArray(),
        users
          .aggregate([
            { $match: { createdAt: { $gte: firstMonth() } } },
            { $group: { _id: monthOf("$createdAt"), users: { $sum: 1 } } },
          ])
          .toArray(),
        products
          .aggregate([
            { $match: { status: { $ne: "deleted" } } },
            { $group: { _id: "$categoryId", count: { $sum: 1 } } },
            {
              $lookup: {
                from: "categories",
                localField: "_id",
                foreignField: "_id",
                as: "category",
              },
            },
            { $project: { _id: 0, name: { $first: "$category.name" }, count: 1 } },
            { $sort: { count: -1, name: 1 } },
          ])
          .toArray(),
        sellerApplications.countDocuments({ status: "pending" }),
      ]);
    const countOf = (rows: Document[], id: string): number =>
      rows.find((row) => row._id === id)?.count ?? 0;
    const sum = (rows: Document[]) => rows.reduce((total, row) => total + row.count, 0);
    return {
      totalUsers: sum(roles),
      totalSellers: countOf(roles, "seller"),
      totalBuyers: countOf(roles, "buyer"),
      totalProducts: sum(statuses),
      pendingProducts: countOf(statuses, "pending"),
      pendingApplications: applications,
      totalOrders,
      paidOrders: revenue?.count ?? 0,
      grossRevenue: round2(revenue?.gross ?? 0),
      commission: round2(revenue?.commission ?? 0),
      monthly: fillMonths(monthly, ["sales", "revenue"]),
      signups: fillMonths(signups, ["users"]),
      categories,
    };
  }),
);
