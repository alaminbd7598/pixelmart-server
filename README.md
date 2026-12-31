# PixelMart Server

The Express and MongoDB API behind PixelMart, a multi-vendor marketplace for digital products. It handles products, orders, Stripe payments, private files, reviews, statistics and AI recommendations.

- **Live API:** https://pixelmart-server-psi.vercel.app
- **Live site:** https://pixelmart-client-gray.vercel.app
- **Client repository:** https://github.com/alaminbd7598/pixelmart-client

## Key features

- Search, filters, sorting and pagination in MongoDB, with total, page, total pages and page size in every list.
- Role and ownership checks on every private route.
- Stripe Checkout that is started and verified by the server. A browser can never mark an order as paid.
- Private product files with download links that work for five minutes, only for people who paid.
- Aggregation pipelines for the buyer, seller and admin dashboards.
- Gemini recommendations based on the live catalogue. The key stays on the server.

## How Express verifies Better Auth

1. Better Auth runs in the Next.js app. After login the browser asks it for a JWT that lasts 15 minutes. It is signed with a private key that never leaves the client app's database.
2. The browser sends the token as `Authorization: Bearer <token>`.
3. `verifyToken` in `src/middleware/auth.ts` loads the public keys from `<client>/api/auth/jwks`, caches them, and checks the signature, issuer, audience and expiry.
4. The user id comes from the verified token. Role and status are then read from the `users` collection, so blocking a user or changing a role works at once. Ids and roles sent by the browser are ignored.
5. `verifyBuyer`, `verifySeller` and `verifyAdmin` check the role. Ownership helpers check that a product, order or review belongs to the caller.

| Situation | Status | Code |
|---|---|---|
| No token | 401 | `TOKEN_MISSING` |
| Changed or wrong token | 401 | `TOKEN_INVALID` |
| Expired token | 401 | `TOKEN_EXPIRED` |
| Blocked account, wrong role or not the owner | 403 | |

## How a payment is verified

1. The buyer sends product ids only. The server reads the prices, creates a pending order and opens a Stripe Checkout session.
2. When the buyer returns, or when Stripe calls the signed webhook, the server reads the session from Stripe.
3. The order is completed only if Stripe says it is paid and the amount and currency match. A webhook and a redirect that arrive together count once.

## Database

Six collections: `users`, `categories`, `products`, `sellerApplications`, `orders` (with payment details inside) and `reviews`. The cart and wishlist are fields of a user. Better Auth adds its own technical collections.

Indexes are defined in `src/scripts/indexes.ts`, each with the query it serves.

## Main routes (`/api/v1`)

| Route | Access |
|---|---|
| `GET /products`, `/products/:slug`, `/categories`, `/creators/:id` | Public |
| `POST /ai/recommend` | Public, rate limited |
| `/me`, `/me/cart`, `/me/wishlist`, `/orders`, `/reviews` | Signed in |
| `POST /orders/checkout` | Buyer |
| `POST /payments/verify`, `/payments/cancel` | Owner of the order |
| `POST /payments/webhook` | Stripe signature |
| `/seller/products`, `/seller/reviews`, `/stats/seller` | Seller |
| `/admin/*`, `/stats/admin` | Admin |

## npm packages

| Package | Used for |
|---|---|
| express, typescript, tsx | Server and TypeScript |
| mongodb | Database driver |
| jose | JWT verification |
| stripe | Payments |
| @vercel/blob | Private file storage |
| zod | Input validation |
| multer | Image uploads, passed on to imgbb |
| helmet, cors, compression, express-rate-limit | Security and speed |
| @better-auth/utils | Password hash for the first accounts |
| dotenv | Local environment variables |

## Run it locally

Needs Node.js 20 or newer and MongoDB.

```bash
npm install
cp .env.example .env   # then fill in the values
npm run db:setup       # indexes, categories, first accounts and starter products
npm run dev
```

`npm run build` checks the types and runs the same setup, which only adds what is missing. Without a Blob store, files are kept in `.uploads` during local development.
