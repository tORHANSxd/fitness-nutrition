/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  agentRules: false,
  async rewrites() {
    return [
      { source: "/manual", destination: "/manual/index.html" },
      { source: "/manual/", destination: "/manual/index.html" },
    ];
  },
  async headers() {
    return [
      {
        source: "/manual/sw.js",
        headers: [
          { key: "Cache-Control", value: "no-cache, no-store, must-revalidate" },
          { key: "Service-Worker-Allowed", value: "/manual" },
        ],
      },
      {
        source: "/manual/manifest.webmanifest",
        headers: [
          { key: "Content-Type", value: "application/manifest+json; charset=utf-8" },
        ],
      },
    ];
  },
};

export default nextConfig;

