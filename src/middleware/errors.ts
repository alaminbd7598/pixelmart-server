import type { ErrorRequestHandler, RequestHandler } from "express";
import { MongoServerError } from "mongodb";
import multer from "multer";
import { ApiError } from "../utils/http.js";

export const routeNotFound: RequestHandler = (req, _res, next) => {
  next(new ApiError(404, `No route for ${req.method} ${req.path}`, "ROUTE_NOT_FOUND"));
};

export const errorHandler: ErrorRequestHandler = (error, _req, res, next) => {
  if (res.headersSent) return next(error);

  let status = 500;
  let message = "Something went wrong on our side. Please try again";
  let code: string | undefined = "SERVER_ERROR";
  let fields: Record<string, string> | undefined;

  if (error instanceof ApiError) {
    ({ status, message, code, fields } = error);
  } else if (error instanceof multer.MulterError) {
    status = 400;
    code = "UPLOAD";
    message = error.code === "LIMIT_FILE_SIZE" ? "The image must be 4 MB or smaller" : error.message;
  } else if (error instanceof MongoServerError && error.code === 11000) {
    status = 409;
    code = "DUPLICATE";
    message = "This already exists";
  } else if (error?.type === "entity.parse.failed") {
    status = 400;
    code = "BAD_JSON";
    message = "The request body is not valid JSON";
  } else {
    console.error(error);
  }
  res.status(status).json({ success: false, message, code, fields });
};
