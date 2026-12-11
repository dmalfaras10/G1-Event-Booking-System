const jwt = require("jsonwebtoken");

// Load signing secret from environment variables
const JWT_SECRET_KEY = process.env.JWT_SECRET_KEY;

// Fail fast on startup if the secret key is missing
if (!JWT_SECRET_KEY) {
  throw new Error("Missing JWT_SECRET_KEY environment variable");
}

// Generate a signed JWT access token containing non-sensitive user claims
module.exports.createAccessToken = (user) => {
  const data = {
    id: user._id,
    email: user.email,
    isAdmin: Boolean(user.isAdmin),
  };

  return jwt.sign(data, JWT_SECRET_KEY, {});
};

// Express middleware to verify the incoming JWT and attach decoded claims to req.user
module.exports.verify = (req, res, next) => {
  // Read the Authorization header
  const authHeader = req.headers.authorization;

  if (!authHeader) {
    return res.status(401).send({
      auth: "Failed",
      message: "No Token Provided",
    });
  }

  // Extract token after "Bearer " prefix, or fall back to raw header value
  const parts = authHeader.split(" ");
  const token = parts.length === 2 && parts[0] === "Bearer" ? parts[1] : authHeader;

  // Verify token signature and expiration using JWT_SECRET_KEY
  jwt.verify(token, JWT_SECRET_KEY, (err, decodedToken) => {
    if (err) {
      return res.status(403).send({
        auth: "Failed",
        message: err.message,
      });
    }

    // Store decoded payload on req for downstream routes and middleware
    req.user = decodedToken;
    next();
  });
};

// Express middleware to allow only authenticated admin users (must run after verify)
module.exports.verifyAdmin = (req, res, next) => {
  if (!req.user) {
    return res.status(401).send({
      auth: "Failed",
      message: "Authentication required",
    });
  } else if (req.user.isAdmin === true) {
    next();
  } else {
    return res.status(403).send({
      auth: "Failed",
      message: "Action Forbidden. Admin access required.",
    });
  }
};

// Centralized Express error-handling middleware
module.exports.errorHandler = (err, req, res, next) => {
  // Mongoose schema violations (bad ObjectId, failed cast, failed validation)
  // are caused by the request payload, so they are client errors, not 500s
  const isSchemaError = err.name === "CastError" || err.name === "ValidationError";

  // Default to HTTP 500 and generic message when error metadata is absent
  const statusCode = err.status || (isSchemaError ? 400 : 500);
  const errorMessage = err.message || "Internal Server Error";

  res.status(statusCode).json({
    error: {
      message: errorMessage,
      errorCode: err.code || "SERVER_ERROR",
      details: err.details || null,
    },
  });
};
