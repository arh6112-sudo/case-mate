import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  reactStrictMode: true,
  webpack(config, { isServer, webpack }) {
    // manifold-3d's Emscripten loader contains Node-only branches; stub them in the browser bundle.
    config.resolve = config.resolve ?? {};
    config.resolve.fallback = { ...(config.resolve.fallback ?? {}), fs: false, path: false, module: false, url: false, crypto: false };
    if (!isServer) {
      // `import('node:module')` etc. → bare specifiers, which the fallbacks above turn into empty modules.
      config.plugins.push(
        new webpack.NormalModuleReplacementPlugin(/^node:/, (resource: { request: string }) => {
          resource.request = resource.request.replace(/^node:/, '');
        }),
      );
    }
    return config;
  },
};

export default nextConfig;
