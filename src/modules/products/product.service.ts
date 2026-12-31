import { type Document, type Filter, ObjectId } from "mongodb";
import type { z } from "zod";
import { collections } from "../../config/db.js";
import type { Product, User } from "../../types.js";
import { badRequest, notFound } from "../../utils/http.js";
import { asString, containsRegex, round2, uniqueSlug } from "../../utils/text.js";
import {
  assertAllowedFile,
  extensionOf,
  removeFile,
  sellerPrefix,
  storedFileSize,
} from "../uploads/storage.js";
import type { createProductSchema, updateProductSchema } from "./product.schema.js";

/** What a visitor may see. A blocked seller's products disappear together with the account. */
export const PUBLIC: Filter<Product> = { status: "approved", sellerActive: true };

const withCategory: Document[] = [
  {
    $lookup: {
      from: "categories",
      localField: "categoryId",
      foreignField: "_id",
      pipeline: [{ $project: { name: 1, slug: 1 } }],
      as: "category",
    },
  },
  { $set: { category: { $first: "$category" } } },
];

/** The storage key and the description stay out of lists. */
export const cardStages: Document[] = [
  ...withCategory,
  {
    $project: {
      name: 1,
      slug: 1,
      shortDescription: 1,
      thumbnail: 1,
      price: 1,
      discountPrice: 1,
      effectivePrice: 1,
      fileType: 1,
      fileSize: 1,
      tags: 1,
      sellerId: 1,
      sellerName: 1,
      status: 1,
      rejectionReason: 1,
      totalSales: 1,
      ratingAvg: 1,
      ratingCount: 1,
      createdAt: 1,
      updatedAt: 1,
      submittedAt: 1,
      approvedAt: 1,
      category: 1,
    },
  },
];

export const detailStages: Document[] = [
  ...withCategory,
  {
    $lookup: {
      from: "users",
      localField: "sellerId",
      foreignField: "_id",
      pipeline: [{ $project: { name: 1, image: 1, storeName: 1, bio: 1 } }],
      as: "seller",
    },
  },
  { $set: { seller: { $first: "$seller" }, fileName: "$file.name" } },
  { $project: { file: 0 } },
];

export function searchFilter(term: string): Filter<Product> | null {
  if (!term) return null;
  const pattern = containsRegex(term);
  return {
    $or: [
      { name: pattern },
      { shortDescription: pattern },
      { description: pattern },
      { tags: pattern },
      { sellerName: pattern },
      { fileType: pattern },
    ],
  };
}

/** Turns the Explore page's query string into one MongoDB filter. */
export async function buildPublicFilter(query: Record<string, unknown>): Promise<Filter<Product>> {
  const and: Filter<Product>[] = [PUBLIC];
  const { categories } = await collections();

  const term = asString(query.search);
  if (term) {
    // "ui kit" should also match products whose category carries that name.
    const matching = await categories
      .find({ name: containsRegex(term) }, { projection: { _id: 1 } })
      .toArray();
    const search = searchFilter(term)!;
    and.push({
      $or: [...search.$or!, { categoryId: { $in: matching.map((category) => category._id) } }],
    });
  }

  const category = asString(query.category);
  if (category) {
    const found = await categories.findOne({ slug: category });
    and.push({ categoryId: found?._id ?? new ObjectId() });
  }

  const price: { $gte?: number; $lte?: number } = {};
  const min = Number(asString(query.minPrice) || NaN);
  const max = Number(asString(query.maxPrice) || NaN);
  if (min >= 0) price.$gte = min;
  if (max >= 0) price.$lte = max;
  if (Object.keys(price).length) and.push({ effectivePrice: price });

  const rating = Number(asString(query.rating) || NaN);
  if (rating > 0) and.push({ ratingAvg: { $gte: rating } });

  const fileType = asString(query.fileType).toLowerCase();
  if (fileType) and.push({ fileType });

  return { $and: and };
}

async function assertCategory(categoryId: string) {
  const { categories } = await collections();
  const category = await categories.findOne({ _id: new ObjectId(categoryId), active: true });
  if (!category) throw badRequest("Choose an active category");
  return category._id;
}

/** Reads size and type from storage instead of trusting the form. */
async function readUploadedFile(key: string, seller: User) {
  if (!key.startsWith(sellerPrefix(seller._id)) || key.includes("..")) {
    throw badRequest("Upload the product file again");
  }
  const size = await storedFileSize(key);
  if (size === null) throw badRequest("The product file did not finish uploading. Try again");
  const name = key.split("/").at(-1)!;
  assertAllowedFile(name, size);
  return { file: { key, name, size }, fileType: extensionOf(name), fileSize: size };
}

export async function createProduct(input: z.infer<typeof createProductSchema>, seller: User) {
  const { products } = await collections();
  const { fileKey, categoryId, ...rest } = input;
  const now = new Date();
  const product: Product = {
    _id: new ObjectId(),
    ...rest,
    ...(await readUploadedFile(fileKey, seller)),
    slug: uniqueSlug(rest.name),
    categoryId: await assertCategory(categoryId),
    effectivePrice: round2(rest.discountPrice ?? rest.price),
    fileUpdatedAt: now,
    sellerId: seller._id,
    sellerName: seller.storeName || seller.name,
    sellerActive: true,
    status: "pending",
    rejectionReason: null,
    totalSales: 0,
    ratingAvg: 0,
    ratingCount: 0,
    submittedAt: now,
    approvedAt: null,
    createdAt: now,
    updatedAt: now,
  };
  await products.insertOne(product);
  return publicShape(product);
}

export async function updateProduct(
  product: Product,
  input: z.infer<typeof updateProductSchema>,
  seller: User,
) {
  const { products } = await collections();
  const { fileKey, categoryId, ...rest } = input;
  const now = new Date();
  const newFile =
    fileKey && fileKey !== product.file.key ? await readUploadedFile(fileKey, seller) : null;
  const nextCategory = product.categoryId.equals(categoryId)
    ? product.categoryId
    : await assertCategory(categoryId);

  // Price, tags and notes can change freely. Anything that changes what buyers get
  // or see as the product itself goes back to an Admin.
  const important =
    newFile !== null ||
    rest.name !== product.name ||
    rest.shortDescription !== product.shortDescription ||
    rest.description !== product.description ||
    rest.thumbnail !== product.thumbnail ||
    rest.previews.join("\n") !== product.previews.join("\n") ||
    !nextCategory.equals(product.categoryId);
  const needsReview = important || product.status !== "approved";

  await products.updateOne(
    { _id: product._id, sellerId: seller._id },
    {
      $set: {
        ...rest,
        ...(newFile ? { ...newFile, fileUpdatedAt: now } : {}),
        categoryId: nextCategory,
        effectivePrice: round2(rest.discountPrice ?? rest.price),
        updatedAt: now,
        ...(needsReview ? { status: "pending", rejectionReason: null, submittedAt: now } : {}),
      },
    },
  );
  if (newFile) await removeFile(product.file.key);
  return { status: needsReview ? "pending" : product.status };
}

/**
 * Products that were bought are kept (hidden) so that buyers can still download them.
 * Products without sales are removed together with their file.
 */
export async function deleteProduct(product: Product) {
  const { products, orders, users } = await collections();
  const sold = await orders.findOne(
    { "items.productId": product._id, status: { $in: ["completed", "pending"] } },
    { projection: { _id: 1 } },
  );
  if (sold) {
    await products.updateOne(
      { _id: product._id },
      { $set: { status: "deleted", updatedAt: new Date() } },
    );
  } else {
    await products.deleteOne({ _id: product._id });
    await removeFile(product.file.key);
  }
  await users.updateMany(
    { $or: [{ cart: product._id }, { wishlist: product._id }] },
    { $pull: { cart: product._id, wishlist: product._id } },
  );
  return { removed: true, keptForBuyers: Boolean(sold) };
}

export async function findProduct(id: ObjectId) {
  const { products } = await collections();
  const product = await products.findOne({ _id: id, status: { $ne: "deleted" } });
  if (!product) throw notFound("Product");
  return product;
}

export function publicShape({ file, ...product }: Product) {
  return { ...product, fileName: file.name };
}
