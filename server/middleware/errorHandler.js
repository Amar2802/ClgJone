import logger from "../utils/logger.js";

// Not Found handler
export const notFound = (req, res, next) => {
  const error = new Error(`Not Found - ${req.originalUrl}`);
  res.status(404);
  next(error);
};

// Central Error Handler
export const errorHandler = (err, req, res, next) => {
  let statusCode = res.statusCode === 200 ? 500 : res.statusCode;
  let message = err.message || "An unexpected error occurred";

  // Handle MongoDB duplicate key errors (code 11000)
  if (err.code === 11000) {
    statusCode = 400;
    const field = Object.keys(err.keyValue || {})[0] || "field";
    message = `An account with this ${field} already exists.`;
  } else if (err.name === "CastError") {
    statusCode = 400;
    message = `Invalid ${err.path || "identifier"} format`;
  } else if (err.name === "ValidationError") {
    statusCode = 400;
    message = Object.values(err.errors).map((e) => e.message).join(", ") || "Validation failed";
  }

  res.status(statusCode);

  // Log error using Winston
  logger.error(
    `${statusCode} - ${message} - ${req.method} ${req.originalUrl} - IP: ${req.ip} \nStack: ${err.stack}`
  );

  res.json({
    message,
    stack: process.env.NODE_ENV === "production" ? null : err.stack,
  });
};
