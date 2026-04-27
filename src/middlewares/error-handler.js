export const notFoundHandler = (req, res) => {
  res.status(404).json({
    ok: false,
    error: {
      code: "NOT_FOUND",
      message: `Ruta no encontrada: ${req.method} ${req.originalUrl}`,
    },
  });
};

export const errorHandler = (error, _req, res, _next) => {
  const statusCode = error.statusCode || 500;

  if (statusCode >= 500) {
    console.error(error);
  }

  res.status(statusCode).json({
    ok: false,
    error: {
      code: error.code || "INTERNAL_ERROR",
      message: error.message || "Ocurrio un error inesperado.",
      details: error.details || undefined,
    },
  });
};
