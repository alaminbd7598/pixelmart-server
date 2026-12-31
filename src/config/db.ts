import { MongoClient, type Collection, type Db } from "mongodb";
import { env } from "./env.js";
import type { Category, Order, Product, Review, SellerApplication, User } from "../types.js";

/**
 * One client per process. On Vercel a warm function reuses it between requests,
 * so the pool is not opened again for every call.
 */
let clientPromise: Promise<MongoClient> | undefined;

function getClient() {
  if (!env.mongoUri) throw new Error("MONGODB_URI is not set");
  clientPromise ??= new MongoClient(env.mongoUri, {
    maxPoolSize: 10,
    // A connection that slept with the function may be dead: drop it instead of waiting on it.
    maxIdleTimeMS: 60_000,
    socketTimeoutMS: 15_000,
    serverSelectionTimeoutMS: 8000,
  })
    .connect()
    .catch((error) => {
      clientPromise = undefined; // let the next request try again
      throw error;
    });
  return clientPromise;
}

export async function getDb(): Promise<Db> {
  return (await getClient()).db(env.dbName);
}

export interface Collections {
  users: Collection<User>;
  categories: Collection<Category>;
  products: Collection<Product>;
  sellerApplications: Collection<SellerApplication>;
  orders: Collection<Order>;
  reviews: Collection<Review>;
}

export async function collections(): Promise<Collections> {
  const db = await getDb();
  return {
    users: db.collection<User>("users"),
    categories: db.collection<Category>("categories"),
    products: db.collection<Product>("products"),
    sellerApplications: db.collection<SellerApplication>("sellerApplications"),
    orders: db.collection<Order>("orders"),
    reviews: db.collection<Review>("reviews"),
  };
}

export async function closeDb() {
  if (clientPromise) await (await clientPromise).close();
  clientPromise = undefined;
}
