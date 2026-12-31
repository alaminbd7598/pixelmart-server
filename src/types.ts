import type { ObjectId } from "mongodb";

export const ROLES = ["buyer", "seller", "admin"] as const;
export type Role = (typeof ROLES)[number];
export type AccountStatus = "active" | "blocked";

/** Created by Better Auth. `role` and `status` can only be changed by an Admin route. */
export interface User {
  _id: ObjectId;
  name: string;
  email: string;
  emailVerified: boolean;
  image?: string | null;
  role: Role;
  status: AccountStatus;
  phone?: string | null;
  bio?: string | null;
  storeName?: string | null;
  storeDescription?: string | null;
  website?: string | null;
  wishlist?: ObjectId[];
  cart?: ObjectId[];
  createdAt: Date;
  updatedAt: Date;
}

export interface Category {
  _id: ObjectId;
  name: string;
  slug: string;
  description: string;
  active: boolean;
  createdAt: Date;
}

export const PRODUCT_STATUSES = ["pending", "approved", "rejected", "archived"] as const;
export type ProductStatus = (typeof PRODUCT_STATUSES)[number] | "deleted";

export interface ProductFile {
  /** Key inside the private store. It is never sent to the browser. */
  key: string;
  name: string;
  size: number;
}

export interface Product {
  _id: ObjectId;
  name: string;
  slug: string;
  categoryId: ObjectId;
  shortDescription: string;
  description: string;
  thumbnail: string;
  previews: string[];
  file: ProductFile;
  fileType: string;
  fileSize: number;
  price: number;
  discountPrice: number | null;
  /** discountPrice when there is one, otherwise price. Used to sort and filter. */
  effectivePrice: number;
  tags: string[];
  version: string;
  releaseNote: string;
  fileUpdatedAt: Date;
  sellerId: ObjectId;
  sellerName: string;
  /** False while the owner is blocked or is no longer a Seller. */
  sellerActive: boolean;
  status: ProductStatus;
  rejectionReason: string | null;
  totalSales: number;
  ratingAvg: number;
  ratingCount: number;
  submittedAt: Date;
  approvedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface SellerApplication {
  _id: ObjectId;
  userId: ObjectId;
  storeName: string;
  storeDescription: string;
  phone: string;
  portfolioUrl: string;
  productTypes: string[];
  status: "pending" | "approved" | "rejected";
  reviewNote: string | null;
  reviewedBy: ObjectId | null;
  reviewedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface OrderItem {
  productId: ObjectId;
  sellerId: ObjectId;
  sellerName: string;
  name: string;
  slug: string;
  thumbnail: string;
  quantity: 1;
  regularPrice: number;
  /** What the buyer pays for this item. */
  price: number;
  commission: number;
  net: number;
  downloadCount: number;
  lastDownloadedAt: Date | null;
}

export type OrderStatus = "pending" | "completed" | "failed" | "cancelled";
export type PaymentStatus = "unpaid" | "paid" | "failed" | "cancelled";

export interface Payment {
  gateway: "stripe";
  status: PaymentStatus;
  sessionId: string | null;
  transactionId: string | null;
  amount: number;
  currency: string;
  validatedAt: Date | null;
  /** What Stripe answered when the server checked the payment. No card data. */
  validation: {
    source: "redirect" | "webhook";
    sessionStatus: string | null;
    paymentStatus: string;
    amountMatched: boolean;
    livemode: boolean;
  } | null;
}

export interface Order {
  _id: ObjectId;
  orderNo: string;
  buyerId: ObjectId;
  buyerName: string;
  buyerEmail: string;
  items: OrderItem[];
  subtotal: number;
  discount: number;
  total: number;
  status: OrderStatus;
  payment: Payment;
  createdAt: Date;
  updatedAt: Date;
  paidAt: Date | null;
}

export interface Review {
  _id: ObjectId;
  productId: ObjectId;
  sellerId: ObjectId;
  buyerId: ObjectId;
  orderId: ObjectId;
  rating: number;
  comment: string;
  status: "visible" | "removed";
  moderationReason: string | null;
  createdAt: Date;
  updatedAt: Date;
}
