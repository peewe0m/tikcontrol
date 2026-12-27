export default {
  devIndicators: false,
  poweredByHeader: false,
  async headers() {
    const policy = [
      "default-src 'self'",
      "base-uri 'none'",
      "object-src 'none'",
      "form-action 'self'",
      "img-src 'self' data: blob:",
      "style-src 'self' 'unsafe-inline'",
      "script-src 'self' 'unsafe-inline'",
      "connect-src 'self' http://127.0.0.1:47831",
      "frame-ancestors 'none'",
    ];
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "no-referrer" },
          {
            key: "Permissions-Policy",
            value: "camera=(), microphone=(), geolocation=()",
          },
          ...(process.env.NODE_ENV === "production" &&
          !process.env.CODEX_PREVIEW_HOST
            ? [
                { key: "Content-Security-Policy", value: policy.join("; ") },
                { key: "X-Frame-Options", value: "DENY" },
              ]
            : []),
        ],
      },
    ];
  },
  allowedDevOrigins: process.env.CODEX_PREVIEW_HOST
    ? [process.env.CODEX_PREVIEW_HOST]
    : [],
  async rewrites() {
    return [
      {
        source: "/api/v1/:path*",
        destination: "http://127.0.0.1:4000/api/v1/:path*",
      },
    ];
  },
};
