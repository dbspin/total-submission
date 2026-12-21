import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Self-contained build output so the installed copy under
  // ~/Library/Application Support does not need node_modules at runtime.
  output: "standalone",
  // Native modules: must not be bundled. hyperswarm (direct sync between two
  // computers) loads its prebuilt .node files by a run-time lookup.
  serverExternalPackages: ["better-sqlite3", "hyperswarm", "hyperdht", "udx-native", "sodium-native", "sodium-universal", "require-addon"],
  // Some server code reads files at paths only known at run time, so the
  // tracer copies the whole project folder into the build. Keep out the local
  // data folder (an installed copy must not ship or overwrite a development
  // database) and the Node download cache (200+ MB). These patterns match
  // anywhere in a path, node_modules included, so keep them specific: a bare
  // "dist/**" or "src/**" drops parts of Next itself and the app won't start.
  outputFileTracingExcludes: {
    "*": ["data/**", "build/cache/**"],
  },
  experimental: {
    // Coming back to a section within half a minute shows the page at once instead of
    // asking the server again; any save (a server action) clears it, so edits show.
    staleTimes: { dynamic: 30 },
    serverActions: {
      // Scripts, treatments and showreels are bigger than the 1 MB default.
      bodySizeLimit: "25mb",
    },
  },
};

export default nextConfig;
