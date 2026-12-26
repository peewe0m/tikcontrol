export default {
  devIndicators: false,
  async rewrites() {
    return [
      {
        source: "/api/v1/health",
        destination: "http://127.0.0.1:4000/api/v1/health",
      },
    ];
  },
};
