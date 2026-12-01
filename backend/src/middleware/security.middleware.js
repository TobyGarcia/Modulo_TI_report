function createRateLimiter({ windowMs, max, keyGenerator = (req) => req.ip, message }) {
  const hits = new Map();
  // Eliminar ventanas vencidas incluso cuando una IP no vuelve a consultar.
  const cleanup = setInterval(() => {
    const now = Date.now();
    for (const [key, record] of hits) {
      if (now >= record.resetAt) hits.delete(key);
    }
  }, windowMs);
  cleanup.unref();

  return (req, res, next) => {
    const now = Date.now();
    const key = keyGenerator(req) || 'unknown';
    const record = hits.get(key);
    const current = !record || now >= record.resetAt
      ? { count: 0, resetAt: now + windowMs }
      : record;

    current.count += 1;
    hits.set(key, current);
    res.setHeader('RateLimit-Limit', String(max));
    res.setHeader('RateLimit-Remaining', String(Math.max(0, max - current.count)));

    if (current.count > max) {
      res.setHeader('Retry-After', String(Math.ceil((current.resetAt - now) / 1000)));
      return res.status(429).json({ error: message || 'Demasiadas solicitudes. Intenta nuevamente más tarde.' });
    }
    next();
  };
}

function securityHeaders(req, res, next) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  // Teams muestra las pestañas dentro de un iframe. X-Frame-Options: SAMEORIGIN
  // bloquearía el contenido; CSP permite limitar explícitamente los hosts autorizados.
  res.setHeader(
    'Content-Security-Policy',
    "frame-ancestors 'self' https://teams.microsoft.com https://*.teams.microsoft.com https://*.cloud.microsoft;"
  );
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(self), geolocation=(), microphone=()');
  if (process.env.NODE_ENV === 'production') {
    res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  }
  next();
}

module.exports = { createRateLimiter, securityHeaders };
