import type { ObjectId } from "mongodb";
import { collections, getDb } from "../../config/db.js";
import type { User } from "../../types.js";
import { conflict } from "../../utils/http.js";

/** Keeps `sellerActive` on products in step with the owner's role and status. */
export async function syncSellerProducts(userId: ObjectId) {
  const { users, products } = await collections();
  const user = await users.findOne({ _id: userId });
  if (!user) return;
  await products.updateMany(
    { sellerId: userId },
    {
      $set: {
        sellerActive: user.role === "seller" && user.status === "active",
        sellerName: user.storeName || user.name,
      },
    },
  );
}

/** Blocking also ends every open session, so the browser is logged out. */
export async function endSessions(userId: ObjectId) {
  const db = await getDb();
  await db.collection("session").deleteMany({ userId });
}

export async function assertNotLastAdmin(target: User) {
  if (target.role !== "admin" || target.status !== "active") return;
  const { users } = await collections();
  const others = await users.countDocuments({
    role: "admin",
    status: "active",
    _id: { $ne: target._id },
  });
  if (others === 0) {
    throw conflict("This is the only active Admin. Make another user an Admin first");
  }
}
