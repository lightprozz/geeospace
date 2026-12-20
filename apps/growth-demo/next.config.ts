import type { NextConfig } from 'next';
const config: NextConfig = { devIndicators: false, poweredByHeader: false, distDir: process.env.GROWTH_BUILD_DIR || '.next', outputFileTracingRoot: process.cwd() };
export default config;
