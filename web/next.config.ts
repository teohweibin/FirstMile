import type { NextConfig } from 'next'

const nextConfig: NextConfig = {
  // Both load files at runtime, so they stay out of the bundle.
  serverExternalPackages: ['@electric-sql/pglite', 'pg'],
  outputFileTracingRoot: __dirname,
  outputFileTracingIncludes: {
    '/api/**': ['./node_modules/@electric-sql/pglite/dist/*.{wasm,data,js}'],
  },
  experimental: { optimizePackageImports: ['lucide-react', 'framer-motion'] },
}

export default nextConfig
