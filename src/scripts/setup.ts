import { readFile } from "node:fs/promises";
import { hashPassword } from "@better-auth/utils/password";
import { ObjectId } from "mongodb";
import { categories, products, sellers } from "../../seed/catalog.js";
import { closeDb, collections, getDb } from "../config/db.js";
import { env } from "../config/env.js";
import { extensionOf, sellerPrefix, storeFile } from "../modules/uploads/storage.js";
import type { Product, Role, User } from "../types.js";
import { slugify } from "../utils/text.js";
import { createIndexes } from "./indexes.js";

/**
 * Prepares a database: indexes, categories, the first Admin and starter products.
 * It only adds what is missing, so every deployment can run it.
 */
async function ensureAccount(email: string, password: string, details: Partial<User> & { name: string; role: Role }) {
  const { users } = await collections();
  const existing = await users.findOne({ email });
  if (existing) return existing;
  const now = new Date();
  const user: User = {
    _id: new ObjectId(),
    email,
    emailVerified: false,
    image: null,
    status: "active",
    createdAt: now,
    updatedAt: now,
    ...details,
  };
  await users.insertOne(user);
  // The same record that Better Auth writes when someone registers with a password.
  await (await getDb()).collection("account").insertOne({
    accountId: user._id.toHexString(),
    providerId: "credential",
    userId: user._id,
    password: await hashPassword(password),
    createdAt: now,
    updatedAt: now,
  });
  console.log(`Created the ${details.role} account "${details.name}"`);
  return user;
}

async function addCategories() {
  const collection = (await collections()).categories;
  for (const category of categories) {
    const slug = slugify(category.name);
    await collection.updateOne(
      { slug },
      { $setOnInsert: { ...category, slug, active: true, createdAt: new Date() } },
      { upsert: true },
    );
  }
}

async function addStarterProducts(password: string) {
  const db = await collections();
  const categoryIds = new Map((await db.categories.find().toArray()).map((item) => [item.name, item._id]));
  const owners = new Map<string, User>();
  for (const { key, storeName, bio } of sellers) {
    const seller = await ensureAccount(`${key}@pixelmart.example`, password, {
      name: storeName,
      role: "seller",
      storeName,
      bio,
      image: `/demo/seller-${key}.svg`,
    });
    owners.set(key, seller);
  }
  for (const item of products) {
    const slug = slugify(item.name);
    if (await db.products.findOne({ slug }, { projection: { _id: 1 } })) continue;
    const seller = owners.get(item.seller)!;
    const body = await readFile(new URL(`../../seed/files/${item.file}`, import.meta.url));
    const key = `${sellerPrefix(seller._id)}starter/${item.file}`;
    await storeFile(key, body);
    const image = (number: number) => `/demo/${item.file.replace(/\.\w+$/, "")}-${number}.webp`;
    const now = new Date();
    const product: Product = {
      _id: new ObjectId(),
      name: item.name,
      slug,
      categoryId: categoryIds.get(item.category)!,
      shortDescription: item.shortDescription,
      description: item.description,
      thumbnail: image(1),
      previews: Array.from({ length: item.images }, (_, index) => image(index + 1)),
      file: { key, name: item.file, size: body.length },
      fileType: extensionOf(item.file),
      fileSize: body.length,
      price: item.price,
      discountPrice: item.discountPrice ?? null,
      effectivePrice: item.discountPrice ?? item.price,
      tags: item.tags,
      version: "1.0",
      releaseNote: "",
      fileUpdatedAt: now,
      sellerId: seller._id,
      sellerName: seller.storeName ?? seller.name,
      sellerActive: seller.status === "active" && seller.role === "seller",
      status: "approved",
      rejectionReason: null,
      totalSales: 0,
      ratingAvg: 0,
      ratingCount: 0,
      submittedAt: now,
      approvedAt: now,
      createdAt: now,
      updatedAt: now,
    };
    await db.products.insertOne(product);
    console.log(`Added ${item.name}`);
  }
}

if (!env.mongoUri) {
  console.warn("MONGODB_URI is not set, so the database setup is skipped");
} else {
  const { ADMIN_EMAIL, ADMIN_PASSWORD, DEMO_PASSWORD } = process.env;
  await createIndexes();
  await addCategories();
  if (ADMIN_EMAIL && ADMIN_PASSWORD) {
    await ensureAccount(ADMIN_EMAIL.trim().toLowerCase(), ADMIN_PASSWORD, { name: "PixelMart Admin", role: "admin" });
  }
  if (!DEMO_PASSWORD) console.warn("DEMO_PASSWORD is not set, so starter products are skipped");
  else if (process.env.VERCEL && !env.hasBlobStore) console.warn("No Blob store is connected, so starter products are skipped");
  else await addStarterProducts(DEMO_PASSWORD);
  console.log("The database is ready");
  await closeDb();
}
