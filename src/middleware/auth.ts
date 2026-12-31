import type { NextFunction, Request, RequestHandler, Response } from "express";
import { createRemoteJWKSet, errors, jwtVerify } from "jose";
import { ObjectId } from "mongodb";
import { collections } from "../config/db.js";
import { env } from "../config/env.js";
import type { Role, User } from "../types.js";
import { ApiError, forbidden } from "../utils/http.js";

declare global {
  namespace Express {
    interface Request {
      user?: User;
    }
  }
}

/**
 * Better Auth (in the Next.js app) signs a short-lived JWT for the current session and
 * publishes the public keys at /api/auth/jwks. This API never sees a signing secret:
 * it downloads the public keys, caches them and checks signature, issuer, audience and expiry.
 */
const jwks = createRemoteJWKSet(new URL(`${env.clientUrl}/api/auth/jwks`), {
  cooldownDuration: 10_000,
  timeoutDuration: 8_000,
});

async function authenticate(req: Request): Promise<User> {
  const header = req.headers.authorization ?? "";
  const token = header.startsWith("Bearer ") ? header.slice(7).trim() : "";
  if (!token) throw new ApiError(401, "Please log in to continue", "TOKEN_MISSING");

  let userId: string | undefined;
  try {
    const { payload } = await jwtVerify(token, jwks, {
      issuer: env.clientUrl,
      audience: env.clientUrl,
    });
    userId = payload.sub;
  } catch (error) {
    if (error instanceof errors.JWTExpired) {
      throw new ApiError(401, "Your session has expired. Please log in again", "TOKEN_EXPIRED");
    }
    const unreachable =
      error instanceof errors.JWKSTimeout ||
      error instanceof TypeError ||
      (error as { code?: string }).code === "ERR_JOSE_GENERIC";
    if (unreachable) {
      throw new ApiError(503, "The login service is not reachable right now", "AUTH_UNAVAILABLE");
    }
    throw new ApiError(401, "Your login is not valid. Please log in again", "TOKEN_INVALID");
  }
  if (!userId || !ObjectId.isValid(userId)) {
    throw new ApiError(401, "Your login is not valid. Please log in again", "TOKEN_INVALID");
  }

  // The token proves who is calling. Role and status are read fresh, so blocking a user
  // or changing a role works at once instead of when the token expires.
  const { users } = await collections();
  const user = await users.findOne({ _id: new ObjectId(userId) });
  if (!user) throw new ApiError(401, "This account no longer exists", "TOKEN_INVALID");
  if (user.status === "blocked") {
    throw new ApiError(403, "Your account is blocked. Contact support for help", "ACCOUNT_BLOCKED");
  }
  return user;
}

export const verifyToken: RequestHandler = async (req, _res, next) => {
  req.user = await authenticate(req);
  next();
};

const requireRole = (...roles: Role[]): RequestHandler[] => [
  verifyToken,
  (req: Request, _res: Response, next: NextFunction) => {
    if (!roles.includes(currentUser(req).role)) {
      throw forbidden(`Only ${roles.join(" or ")} accounts can do this`);
    }
    next();
  },
];

export const verifyAdmin = requireRole("admin");
export const verifySeller = requireRole("seller");
export const verifyBuyer = requireRole("buyer");

/** The verified user. Handlers use this and never an id or role sent by the client. */
export function currentUser(req: Request): User {
  if (!req.user) throw new ApiError(401, "Please log in to continue", "TOKEN_MISSING");
  return req.user;
}

export function assertOwner(ownerId: ObjectId, user: User, what = "resource") {
  if (!ownerId.equals(user._id)) throw forbidden(`This ${what} belongs to another account`);
}
