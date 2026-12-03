import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  // pg and exceljs are Node libraries: keep them out of the server bundle.
  serverExternalPackages: ['pg', 'exceljs'],
  experimental: {
    serverActions: {
      // The 2026 workbook is ~330 KB; leave headroom for bigger years.
      bodySizeLimit: '5mb',
    },
  },
};

export default nextConfig;
