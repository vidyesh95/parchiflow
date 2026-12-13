import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "standalone",
  /* config options here */
  experimental: {
    // TypeScript 7 (the Go-native compiler) does not ship the JavaScript compiler API that
    // `next build` uses for its type check by default, so the build runs the project's `tsc`
    // CLI instead. Remove this once TypeScript 7.1 ships that API and Next supports it.
    useTypeScriptCli: true,
    agentFeedback: true,
    // Runs the React Compiler inside Turbopack (Rust) instead of shelling out to Babel, which
    // avoids generating and reparsing code. Next REFUSES TO START without both `reactCompiler:
    // true` above and Turbopack — see the two throws in next/dist/server/config.js. We have no
    // Babel config of our own, so this is the full-gain path.
    //
    // EXPERIMENTAL. If a component starts misbehaving in a way that smells like bad memoization,
    // drop this flag first to fall back to the Babel compiler before hunting the component.
    turbopackRustReactCompiler: true,
    // Removes unreachable work from Turbopack's memory and its persistent cache, in both `dev`
    // and `build`. Without it the cache only grows: `.next/dev` measured 1.8 GB on 2026-10-08.
    // EXPERIMENTAL (16.4). If a build ever serves stale output, drop this before clearing `.next`.
    turbopackGc: true,
    // DEV ONLY — no effect on a production build. Compile a dynamic `import()` target when a
    // server render first reaches it, not at startup. This repo keeps its heaviest code behind
    // `import()` on purpose — pixi.js, the R3F teardown engine, model-viewer, maplibre — so most
    // dev sessions never need them compiled at all. A compile error in one of those surfaces
    // when it is first opened, not when `dev` starts.
    //
    // ⚠️ THE CLIENT TWIN, `turbopackLazyDynamicImports`, IS OFF ON PURPOSE. On 16.4.0 it broke
    // AI Assist (2026-10-21). It emitted a "lazy compilation proxy" chunk for
    // `assistant-root.tsx` that requires the module's `(ecmascript, loader)`, but no emitted chunk
    // defined that loader, so `React.lazy` in `assistant-gate.tsx` threw "the module factory is
    // not available". 16.4.2's lazy-import fix (vercel/next.js#99940) is for a DIFFERENT bug,
    // chunk-list collisions, so it is not a reason to turn the flag back on. After a Next upgrade,
    // re-enable it only if switching AI Assist on in `dev` still works.
    turbopackLazyDynamicImportsSSR: true,
  },
  reactCompiler: true,
  cacheComponents: true,
  partialPrefetching: true,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
