import { execFileSync } from "node:child_process";
import { expect, test } from "./fixtures";

// 書き込みの回数の上限にほかのテストの分が混ざらないように、このファイルは別の回線として送る
test.use({ extraHTTPHeaders: { "CF-Connecting-IP": `10.34.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}` } });

// API だけを確かめる（幅によらないので、スマホの方だけで流す）
test.beforeEach(({ isMobile }) => test.skip(!isMobile, "API なので1回だけ"));

const sql = (command: string) => {
	execFileSync("npx", ["wrangler", "d1", "execute", "DB", "--local", "--json", "--command", command], { encoding: "utf8" });
};

const newId = () => String(8_000_000_000 + Math.floor(Math.random() * 999_999_999));

type Clip = { id: number; kind: string; exactKind: string };

test("returns chorus clips in a form old iPhone apps can read", async ({ request }) => {
	const song = newId();
	sql(
		`INSERT INTO songs (id, title, artist_id, artist_name, duration_ms, youtube_id, verified) VALUES ('${song}', 'e2e chorus', '${newId()}', 'e2e', 200000, 'aaaaaaaaaaa', 1);`,
	);
	const post = async (kind: string) => {
		const res = await request.post(`/api/songs/${song}/moments`, { data: { seconds: 3, endSeconds: 18, kind } });
		expect(res.status()).toBe(201);
		return (await res.json()).moment as Clip;
	};
	const chorus = await post("chorus");
	const intro = await post("intro");
	expect(chorus).toMatchObject({ kind: "vocal", exactKind: "chorus" });
	expect(intro).toMatchObject({ kind: "intro", exactKind: "intro" });

	// 曲のページとフィード
	const { moments } = (await (await request.get(`/api/songs/${song}`)).json()) as { moments: Clip[] };
	expect(moments.find((m) => m.id === chorus.id)).toMatchObject({ kind: "vocal", exactKind: "chorus" });
	const feed = await (await request.get("/api/moments")).text();
	expect(feed).toContain('"exactKind":"chorus"');
	expect(feed).not.toContain('"kind":"chorus"');

	// 種類で絞るときは、本当の種類で分ける
	const listed = async (kind: string) => (await request.get(`/api/songs?kind=${kind}`)).text();
	expect(await listed("chorus")).toContain(song);
	expect(await listed("vocal")).not.toContain(song);

	// 送ったリンクには「サビ」と出る
	expect(await (await request.get(`/c/${chorus.id}`)).text()).toContain("サビ");

	expect((await request.post(`/api/songs/${song}/moments`, { data: { seconds: 3, endSeconds: 18, kind: "unknown" } })).status()).toBe(400);
});
