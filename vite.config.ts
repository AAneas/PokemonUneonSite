import { configDefaults, defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import { execSync } from "node:child_process";
import { createReadStream, existsSync } from "node:fs";
import { extname, isAbsolute, relative, resolve, sep } from "node:path";

/** The version of the site, joined to the blocks of HTML of the « Boîte à propositions »: the commit and the day built. */
function siteVersion(): string {
  let commit = "inconnue";
  try {
    commit = execSync("git rev-parse --short HEAD", { stdio: ["ignore", "pipe", "ignore"] }).toString().trim() || commit;
  } catch {
    // Outside a git repository: the day built says enough.
  }
  return `${commit} (${new Date().toISOString().slice(0, 10)})`;
}

const localPokemonAssets = resolve(
  process.env.POKEMON_ASSETS_DIR ?? resolve(process.cwd(), "..", "Pokémon Uneon", "Pokémon"),
);
const contentTypes: Record<string, string> = {
  ".gif": "image/gif",
  ".jpeg": "image/jpeg",
  ".jpg": "image/jpeg",
  ".png": "image/png",
  ".webp": "image/webp",
};

export default defineConfig(({ mode }) => ({
  plugins: [
    react(),
    {
      name: "local-pokemon-artwork",
      configureServer(server) {
        server.middlewares.use((request, response, next) => {
          const url = request.url ?? "/";
          const assetPrefix = "/pokemon-assets/";
          if (!url.startsWith(assetPrefix)) {
            next();
            return;
          }

          let requestedPath: string;
          try {
            requestedPath = decodeURIComponent(new URL(url, "http://localhost").pathname.slice(assetPrefix.length));
          } catch {
            response.statusCode = 400;
            response.end("Invalid asset path");
            return;
          }
          const filePath = resolve(localPokemonAssets, requestedPath);
          const relativePath = relative(localPokemonAssets, filePath);
          if (relativePath === ".." || relativePath.startsWith(`..${sep}`) || isAbsolute(relativePath)) {
            response.statusCode = 400;
            response.end("Invalid asset path");
            return;
          }
          if (!existsSync(filePath)) {
            response.statusCode = 404;
            response.end();
            return;
          }
          response.setHeader("Content-Type", contentTypes[extname(filePath).toLowerCase()] ?? "application/octet-stream");
          response.setHeader("Cache-Control", "public, max-age=3600");
          createReadStream(filePath).on("error", next).pipe(response);
        });
      },
    },
  ],
  base: "/PokemonUneonSite/",
  define: { __SITE_VERSION__: JSON.stringify(siteVersion()) },
  build: {
    outDir: "dist",
    emptyOutDir: true,
  },
  test: mode === "db"
    ? {
      // `npm run test:db`: the migrations of supabase/migrations applied to a database kept in memory (PGlite), the
      // functions that the site calls, and the adapter of the site on them. Apart from the other tests: they need
      // no browser, and take longer (each password is hashed as on the real database).
      environment: "node",
      include: ["src/**/*.db.test.ts"],
      testTimeout: 120_000,
      hookTimeout: 120_000,
      env: { VITE_SUPABASE_URL: "", VITE_SUPABASE_ANON_KEY: "" },
    }
    : {
      environment: "jsdom",
      setupFiles: "./src/testSetup.ts",
      // The Pokédex renders more than a thousand rows in jsdom: one of its tests takes seconds, and twice as long on a
      // busy machine. The default of five seconds made them fail there without any of their checks failing.
      testTimeout: 20_000,
      // Playwright specs run with `npm run test:e2e`, not vitest; the tests of the database with `npm run test:db`.
      exclude: [...configDefaults.exclude, "**/*.spec.ts", "**/*.db.test.ts"],
      // The tests run on the local adapter, whatever the .env of the machine says: never on the real database.
      env: { VITE_SUPABASE_URL: "", VITE_SUPABASE_ANON_KEY: "" },
    },
}));
