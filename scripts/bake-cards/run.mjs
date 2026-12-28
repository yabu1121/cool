// 切り抜きの共有カードを手元でまとめて描き、R2 に置く。もう置いてあるものは飛ばす。
//   npm run cards:bake             本番の D1 を読み、本番の R2 に置く（wrangler login が要る）
//   npm run cards:bake -- --local  手元の D1 と R2 で試す
import { fileURLToPath } from "node:url";
import { cloudflare } from "@cloudflare/vite-plugin";
import { createServer } from "vite";

const PARALLEL = 4;
const at = (path) => fileURLToPath(new URL(path, import.meta.url));
const local = process.argv.includes("--local");

const server = await createServer({
	configFile: false,
	root: at("."),
	logLevel: "warn",
	server: { port: 5190, strictPort: true, fs: { allow: [at("../..")] } },
	plugins: [cloudflare({ configPath: at("./wrangler.json"), remoteBindings: !local, persistState: { path: at("../../.wrangler/state") } })],
});

const count = { baked: 0, kept: 0, missing: 0, failed: 0 };
try {
	await server.listen();
	const base = "http://localhost:5190";
	const list = await fetch(`${base}/ids`);
	if (!list.ok) throw new Error(`切り抜きの一覧を読めませんでした（${list.status}）`);
	const ids = await list.json();
	console.log(`${local ? "手元" : "本番"}の切り抜き ${ids.length} 本`);
	const work = async () => {
		for (let id = ids.shift(); id !== undefined; id = ids.shift()) {
			const res = await fetch(`${base}/bake/${id}`, { method: "POST" });
			const result = res.ok ? await res.text() : "failed";
			count[result] += 1;
			if (!res.ok) console.error(`切り抜き ${id}：描けませんでした（${res.status}）`);
		}
	};
	await Promise.all(Array.from({ length: PARALLEL }, work));
	console.log(`描いた ${count.baked}・もうあった ${count.kept}・途中で消えた ${count.missing}・失敗 ${count.failed}`);
} finally {
	await server.close();
}
process.exit(count.failed ? 1 : 0);
