import { defineConfig } from "vite";
import react from "@vitejs/plugin-react-swc";
import path from "path";
import { componentTagger } from "lovable-tagger";

// https://vitejs.dev/config/
export default defineConfig(({ mode }) => ({
  server: {
    host: "::",
    port: 8080,
    hmr: {
      overlay: false,
    },
  },
  plugins: [react(), mode === "development" && componentTagger()].filter(Boolean),
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
    dedupe: ["react", "react-dom", "react/jsx-runtime", "react/jsx-dev-runtime"],
  },
  optimizeDeps: {
    // Force pre-bundling for packages that fail commonjs-resolver in rollup.
    // recharts + d3 deps use CJS internally — esbuild interop avoids the
    // "Cannot read properties of undefined (reading 'Component')" error.
    include: [
      "react-hook-form",
      "@hookform/resolvers",
      "@hookform/resolvers/zod",
      "recharts",
      "recharts/es6/component/ResponsiveContainer",
      "@radix-ui/react-select",
    ],
  },
  build: {
    // Raise the warning threshold so CI doesn't flag intentional vendor chunks
    chunkSizeWarningLimit: 600,
    // Ensure CJS deps inside vendor chunks (e.g. @sentry/* sub-packages,
    // some d3 builds) don't break React class component access at init time.
    commonjsOptions: {
      transformMixedEsModules: true,
    },
    rollupOptions: {
      output: {
        manualChunks: {
          'react-vendor': ['react', 'react-dom', 'react-router-dom'],
        },
      },
    },
  },
}));
