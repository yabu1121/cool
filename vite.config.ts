import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { cloudflare } from "@cloudflare/vite-plugin";

// 名前を決めておく。E2E（CLOUDFLARE_ENV=e2e）では名前の後ろに -e2e が付き、cool から見つからなくなるため
const cards = { configPath: "./wrangler.cards.json", config: { name: "cool-cards" } };

export default defineConfig({
	plugins: [react(), cloudflare({ auxiliaryWorkers: [cards] })],
});
