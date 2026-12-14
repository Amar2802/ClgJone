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

  // Handle Firebase & Firestore specific error codes
  if (err.code === "auth/email-already-exists" || err.code === 6 || err.code === 11000) {
    statusCode = 400;
    message = "An account with this email address already exists.";
  } else if (err.code === "auth/invalid-id-token" || err.code === "auth/id-token-expired") {
    statusCode = 401;
    message = "Authentication token expired or invalid.";
  } else if (err.code === "permission-denied" || err.code === 7) {
    statusCode = 403;
    message = "Access denied: insufficient Firestore permissions.";
  } else if (err.code === "not-found" || err.code === 5) {
    statusCode = 404;
    message = "Requested document was not found.";
  } else if (err.name === "CastError") {
    statusCode = 400;
    message = `Invalid ${err.path || "identifier"} format`;
  } else if (err.name === "ValidationError") {
    statusCode = 400;
    message = Object.values(err.errors || {}).map((e) => e.message).join(", ") || err.message || "Validation failed";
  }

  res.status(statusCode);

  // Log error using Winston
  logger.error(
    `${statusCode} - ${message} - ${req.method} ${req.originalUrl} - IP: ${req.ip} \nStack: ${err.stack}`
  );

  res.json({
    message,
    ...(err.code ? { code: err.code } : {}),
    stack: process.env.NODE_ENV === "production" ? null : err.stack,
  });
};
