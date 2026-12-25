/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  // Server-only secrets (GROQ_API_KEY) are read from process.env inside API
  // routes. Do not add them to `env` here: that inlines them into the client.
};

module.exports = nextConfig;
