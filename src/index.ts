import express from "express";
import { app as api } from "./app.js";
import { env } from "./config/env.js";

// Vercel looks for an Express app exported from this file.
const app = express();
app.set("trust proxy", 1);
app.use(api);

if (!process.env.VERCEL) {
  app.listen(env.port, () => console.log(`PixelMart API listening on port ${env.port}`));
}

export default app;
