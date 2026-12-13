const config = {
  poweredByHeader: false,
  devIndicators: false,
  allowedDevOrigins: ['10.211.9.22', '127.0.0.1'],
  experimental: {
    serverActions: {
      bodySizeLimit: '6mb',
    },
  },
  async headers() {
    return [{
      source: '/:path*',
      headers: [
        { key: 'Referrer-Policy', value: 'no-referrer' },
        { key: 'Cache-Control', value: 'no-store' },
      ],
    }];
  },
};

export default config;
