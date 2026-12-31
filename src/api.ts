import compression from "compression";
import cors from "cors";
import express, { Router, type RequestHandler } from "express";
import helmet from "helmet";
import { getDb } from "./config/db.js";
import { env } from "./config/env.js";
import { errorHandler, routeNotFound } from "./middleware/errors.js";
import { aiRoutes } from "./modules/ai/ai.routes.js";
import { adminCategoryRoutes, categoryRoutes } from "./modules/categories/category.routes.js";
import { creatorRoutes } from "./modules/creators/creator.routes.js";
import { adminOrderRoutes, orderRoutes } from "./modules/orders/order.routes.js";
import { adminPaymentRoutes, paymentRoutes, webhookRoute } from "./modules/payments/payment.routes.js";
import { adminProductRoutes } from "./modules/products/admin-product.routes.js";
import { productRoutes } from "./modules/products/product.routes.js";
import { sellerProductRoutes } from "./modules/products/seller-product.routes.js";
import { adminReviewRoutes, reviewRoutes, sellerReviewRoutes } from "./modules/reviews/review.routes.js";
import {
  adminApplicationRoutes,
  applicationRoutes,
} from "./modules/sellerApplications/application.routes.js";
import { statsRoutes } from "./modules/stats/stats.routes.js";
import { uploadRoutes } from "./modules/uploads/upload.routes.js";
import { adminUserRoutes } from "./modules/users/admin-user.routes.js";
import { meRoutes } from "./modules/users/me.routes.js";

export const app = express();

app.set("trust proxy", 1);
// Vercel's type check reads helmet's CommonJS types, where the default export is not callable.
const secureHeaders = helmet as unknown as (options: object) => RequestHandler;
app.use(secureHeaders({ crossOriginResourcePolicy: { policy: "cross-origin" } }));
app.use(compression());
app.use(
  cors({
    origin: env.clientUrl,
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE"],
    allowedHeaders: ["Content-Type", "Authorization"],
    maxAge: 86_400,
  }),
);

// Stripe signs the exact bytes it sends, so this route comes before the JSON parser.
app.use("/api/v1/payments/webhook", webhookRoute);
app.use(express.json({ limit: "200kb" }));

app.get("/", (_req, res) => {
  res.json({ success: true, message: "PixelMart API is running" });
});
app.get("/api/v1/health", async (_req, res) => {
  await (await getDb()).command({ ping: 1 });
  res.json({ success: true, data: { database: "ok" } });
});

const api = Router();
api.use("/categories", categoryRoutes);
api.use("/products", productRoutes);
api.use("/creators", creatorRoutes);
api.use("/reviews", reviewRoutes);
api.use("/ai", aiRoutes);
api.use("/uploads", uploadRoutes);
api.use("/me", meRoutes);
api.use("/seller-applications", applicationRoutes);
api.use("/orders", orderRoutes);
api.use("/payments", paymentRoutes);
api.use("/stats", statsRoutes);

api.use("/seller/products", sellerProductRoutes);
api.use("/seller/reviews", sellerReviewRoutes);

api.use("/admin/users", adminUserRoutes);
api.use("/admin/seller-applications", adminApplicationRoutes);
api.use("/admin/products", adminProductRoutes);
api.use("/admin/categories", adminCategoryRoutes);
api.use("/admin/orders", adminOrderRoutes);
api.use("/admin/payments", adminPaymentRoutes);
api.use("/admin/reviews", adminReviewRoutes);

app.use("/api/v1", api);
app.use(routeNotFound);
app.use(errorHandler);
