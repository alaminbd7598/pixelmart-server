import { Router } from "express";
import type { ObjectId } from "mongodb";
import { z } from "zod";
import { collections } from "../../config/db.js";
import { currentUser, verifyBuyer, verifyToken } from "../../middleware/auth.js";
import type { User } from "../../types.js";
import { conflict, handle, notFound, parse, toObjectId } from "../../utils/http.js";
import { cardStages, PUBLIC } from "../products/product.service.js";

const optionalText = (max: number) => z.string().trim().max(max).default("");

/** Role, status and email are not in this schema, so they cannot be changed here. */
const profileSchema = z.strictObject({
  name: z.string().trim().min(2, "Name needs at least 2 characters").max(60),
  image: z.union([z.literal(""), z.url({ protocol: /^https$/, message: "Use an https:// image link" })]),
  phone: z
    .string()
    .trim()
    .regex(/^$|^[+\d][\d\s()-]{5,19}$/, "Enter a valid phone number")
    .default(""),
  bio: optionalText(400),
});

const sellerProfileSchema = profileSchema.extend({
  storeName: z.string().trim().min(3, "Store name needs at least 3 characters").max(50),
  website: z.union([
    z.literal(""),
    z.url({ protocol: /^https?$/, message: "Enter a full link, like https://example.com" }),
  ]),
});

export const profileOf = (user: User) => ({
  _id: user._id,
  name: user.name,
  email: user.email,
  image: user.image ?? "",
  role: user.role,
  status: user.status,
  phone: user.phone ?? "",
  bio: user.bio ?? "",
  storeName: user.storeName ?? "",
  website: user.website ?? "",
  createdAt: user.createdAt,
});

export const meRoutes = Router();

meRoutes.get(
  "/",
  verifyToken,
  handle(async (req) => profileOf(currentUser(req))),
);

meRoutes.patch(
  "/",
  verifyToken,
  handle(async (req) => {
    const user = currentUser(req);
    const changes = parse(user.role === "seller" ? sellerProfileSchema : profileSchema, req.body);
    const { users, products } = await collections();
    const updated = await users.findOneAndUpdate(
      { _id: user._id },
      { $set: { ...changes, updatedAt: new Date() } },
      { returnDocument: "after" },
    );
    if (!updated) throw notFound("Account");
    if (user.role === "seller") {
      await products.updateMany(
        { sellerId: user._id },
        { $set: { sellerName: updated.storeName || updated.name } },
      );
    }
    return profileOf(updated);
  }),
);

/** Cart and wishlist are arrays on the user document, so they need no extra collection. */
function savedList(field: "cart" | "wishlist") {
  const router = Router();
  router.use(verifyBuyer);

  const list = async (ids: ObjectId[] = []) => {
    const { products } = await collections();
    const items = await products
      .aggregate([{ $match: { ...PUBLIC, _id: { $in: ids } } }, ...cardStages])
      .toArray();
    // Keep the order in which the buyer added them.
    return ids.flatMap((id) => items.filter((item) => item._id.equals(id)));
  };

  router.get("/", handle(async (req) => list(currentUser(req)[field])));

  router.post(
    "/:productId",
    handle(async (req) => {
      const user = currentUser(req);
      const productId = toObjectId(req.params.productId, "Product");
      const { users, products, orders } = await collections();
      if (!(await products.findOne({ ...PUBLIC, _id: productId }))) throw notFound("Product");
      if (field === "cart") {
        const owned = await orders.findOne({
          buyerId: user._id,
          status: "completed",
          "items.productId": productId,
        });
        if (owned) throw conflict("You already own this product. Find it in My Purchases");
      }
      // $addToSet keeps the list free of duplicates.
      const updated = await users.findOneAndUpdate(
        { _id: user._id },
        { $addToSet: { [field]: productId } },
        { returnDocument: "after" },
      );
      return list(updated?.[field]);
    }, 201),
  );

  router.delete(
    "/:productId",
    handle(async (req) => {
      const { users } = await collections();
      const updated = await users.findOneAndUpdate(
        { _id: currentUser(req)._id },
        { $pull: { [field]: toObjectId(req.params.productId, "Product") } },
        { returnDocument: "after" },
      );
      return list(updated?.[field]);
    }),
  );
  return router;
}

meRoutes.use("/cart", savedList("cart"));
meRoutes.use("/wishlist", savedList("wishlist"));
