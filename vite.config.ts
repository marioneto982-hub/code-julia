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
    // Force pre-bundling for packages that fail commonjs-resolver in rollup
    include: ["react-hook-form", "@hookform/resolvers", "@hookform/resolvers/zod"],
  },
  build: {
    // Raise the warning threshold so CI doesn't flag intentional vendor chunks
    chunkSizeWarningLimit: 600,
    rollupOptions: {
      output: {
        manualChunks: (id) => {
          // React core — tiny but must be isolated to avoid duplication
          if (id.includes("node_modules/react/") ||
              id.includes("node_modules/react-dom/") ||
              id.includes("node_modules/react/jsx-runtime") ||
              id.includes("node_modules/scheduler/")) {
            return "vendor-react";
          }

          // Routing
          if (id.includes("node_modules/react-router") ||
              id.includes("node_modules/@remix-run/")) {
            return "vendor-router";
          }

          // Data-fetching
          if (id.includes("node_modules/@tanstack/")) {
            return "vendor-query";
          }

          // Supabase SDK
          if (id.includes("node_modules/@supabase/")) {
            return "vendor-supabase";
          }

          // Icons — lucide ships ~4 MB of SVGs; tree-shaking helps but still large
          if (id.includes("node_modules/lucide-react/")) {
            return "vendor-lucide";
          }

          // Radix UI primitives (used by shadcn components)
          if (id.includes("node_modules/@radix-ui/")) {
            return "vendor-radix";
          }

          // Date utilities
          if (id.includes("node_modules/date-fns/")) {
            return "vendor-date-fns";
          }

          // Everything else in node_modules goes to a generic vendor chunk
          if (id.includes("node_modules/")) {
            return "vendor-misc";
          }
        },
      },
    },
  },
}));
