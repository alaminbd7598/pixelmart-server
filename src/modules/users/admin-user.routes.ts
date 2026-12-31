import { Router } from "express";
import type { Filter } from "mongodb";
import { z } from "zod";
import { collections } from "../../config/db.js";
import { verifyAdmin } from "../../middleware/auth.js";
import { ROLES, type User } from "../../types.js";
import { handle, notFound, parse, toObjectId } from "../../utils/http.js";
import { paginate, readPage } from "../../utils/pagination.js";
import { asString, containsRegex, round2 } from "../../utils/text.js";
import { profileOf } from "./me.routes.js";
import { assertNotLastAdmin, endSessions, syncSellerProducts } from "./user.service.js";

export const adminUserRoutes = Router();
adminUserRoutes.use(verifyAdmin);

adminUserRoutes.get(
  "/",
  handle(async (req) => {
    const { users } = await collections();
    const filter: Filter<User> = {};
    const role = asString(req.query.role);
    if ((ROLES as readonly string[]).includes(role)) filter.role = role as User["role"];
    const status = asString(req.query.status);
    if (status === "active" || status === "blocked") filter.status = status;
    const search = asString(req.query.search);
    if (search) filter.$or = [{ name: containsRegex(search) }, { email: containsRegex(search) }];
    return paginate(users, [{ $match: filter }], readPage(req.query), { createdAt: -1 }, [
      { $project: { name: 1, email: 1, image: 1, role: 1, status: 1, createdAt: 1 } },
    ]);
  }),
);

async function findUser(id: unknown) {
  const { users } = await collections();
  const user = await users.findOne({ _id: toObjectId(id, "User") });
  if (!user) throw notFound("User");
  return user;
}

adminUserRoutes.get(
  "/:id",
  handle(async (req) => {
    const user = await findUser(req.params.id);
    const { orders, products, reviews } = await collections();
    const [spending, productCount, reviewCount] = await Promise.all([
      orders
        .aggregate([
          { $match: { buyerId: user._id, status: "completed" } },
          { $group: { _id: null, orders: { $sum: 1 }, spent: { $sum: "$total" } } },
        ])
        .toArray(),
      products.countDocuments({ sellerId: user._id, status: { $ne: "deleted" } }),
      reviews.countDocuments({ buyerId: user._id }),
    ]);
    return {
      ...profileOf(user),
      stats: {
        orders: spending[0]?.orders ?? 0,
        spent: round2(spending[0]?.spent ?? 0),
        products: productCount,
        reviews: reviewCount,
      },
    };
  }),
);

adminUserRoutes.patch(
  "/:id/role",
  handle(async (req) => {
    const { role } = parse(z.object({ role: z.enum(ROLES) }), req.body);
    const user = await findUser(req.params.id);
    if (role !== "admin") await assertNotLastAdmin(user);
    const { users } = await collections();
    await users.updateOne({ _id: user._id }, { $set: { role, updatedAt: new Date() } });
    await syncSellerProducts(user._id);
    return { role };
  }),
);

adminUserRoutes.patch(
  "/:id/status",
  handle(async (req) => {
    const { status } = parse(z.object({ status: z.enum(["active", "blocked"]) }), req.body);
    const user = await findUser(req.params.id);
    if (status === "blocked") await assertNotLastAdmin(user);
    const { users } = await collections();
    await users.updateOne({ _id: user._id }, { $set: { status, updatedAt: new Date() } });
    if (status === "blocked") await endSessions(user._id);
    await syncSellerProducts(user._id);
    return { status };
  }),
);
