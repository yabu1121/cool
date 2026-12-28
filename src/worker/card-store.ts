// 共有カードの置き場所（R2）。描くのは重い（1枚で CPU を300ミリ秒以上使う）ので、同じカードは1度だけ描いて、ずっと置く
import { and, eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";
import { cardFor, type CardName, momentCard, songCard } from "./cards";
import { moments, songs } from "./db/schema";

type Store = Pick<Env, "DB" | "CARDS">;
type Defer = (task: Promise<unknown>) => void;

// カードの柄を変えたら上げる。X などは画像を URL ごとに覚えているので、URL を変えて取り直させる。
// 置き場所の名前にも入るので、上げたら本番に出す前に npm run cards:bake で先に描いておく
export const CARD_VERSION = 3;

// API（index.ts の visible）と同じ。隠したものと、削除の途中のものは出さない
export const visible = and(eq(moments.hidden, false), eq(moments.deleting, false));

export const loadMoment = async (env: Store, id: number) => {
	const [row] = await drizzle(env.DB)
		.select({ moment: moments, song: songs })
		.from(moments)
		.innerJoin(songs, eq(moments.songId, songs.id))
		.where(and(eq(moments.id, id), visible))
		.limit(1);
	return row ?? null;
};

type MomentRow = NonNullable<Awaited<ReturnType<typeof loadMoment>>>;

// カードに描く中身から名前を作る。曲名があとから直ると名前も変わるので、古いカードを出し続けない
const digest = async (parts: unknown[]) => {
	const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(JSON.stringify(parts)));
	return Array.from(new Uint8Array(hash).slice(0, 8), (b) => b.toString(16).padStart(2, "0")).join("");
};

const draw = async (env: Store, key: string, make: () => Promise<Response>, defer: Defer) => {
	const png = await (await make()).arrayBuffer();
	// 置けなくても、描いたカードは返す。次に頼まれたときにまた描いて置く
	defer(env.CARDS.put(key, png, { httpMetadata: { contentType: "image/png" } }).catch((e) => console.error("card put", key, e)));
	return png;
};

const momentCardOf = async ({ moment, song }: MomentRow, chosen?: CardName) => {
	const card = cardFor(moment.id, chosen);
	const data = {
		title: song.title,
		artist: song.artistName,
		kind: moment.kind,
		seconds: moment.seconds,
		endSeconds: moment.endSeconds,
		durationMs: song.durationMs,
	};
	const hash = await digest([data.title, data.artist, data.kind, data.seconds, data.endSeconds, data.durationMs]);
	return {
		key: `v${CARD_VERSION}/c/${moment.id}/${card}-${hash}.png`,
		make: () => momentCard({ ...data, card }),
	};
};

// R2 が読めないときも、描いて返す
const stored = (env: Store, key: string) =>
	env.CARDS.get(key).catch((e) => {
		console.error("card get", key, e);
		return null;
	});

export const momentImage = async (env: Store, row: MomentRow, chosen: CardName | undefined, defer: Defer) => {
	const { key, make } = await momentCardOf(row, chosen);
	const hit = await stored(env, key);
	return hit ? hit.body : draw(env, key, make, defer);
};

export const songImage = async (env: Store, song: { id: string; title: string; artistName: string }, count: number, defer: Defer) => {
	const key = `v${CARD_VERSION}/s/${song.id}/${await digest([song.title, song.artistName, count])}.png`;
	const hit = await stored(env, key);
	return hit ? hit.body : draw(env, key, () => songCard({ title: song.title, artist: song.artistName, count }), defer);
};

// 頼まれる前に描いて置く（投稿されたときと、npm run cards:bake）。もうあれば何もしない
export const bakeMoment = async (env: Store, id: number) => {
	const row = await loadMoment(env, id);
	if (!row) return "missing";
	const { key, make } = await momentCardOf(row);
	if (await env.CARDS.head(key)) return "kept";
	const png = await (await make()).arrayBuffer();
	await env.CARDS.put(key, png, { httpMetadata: { contentType: "image/png" } });
	return "baked";
};
