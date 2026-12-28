import { and, eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";
import { moments, songs } from "./db/schema";

// API（index.ts の visible）と同じ。隠したものと、削除の途中のものは出さない
export const visible = and(eq(moments.hidden, false), eq(moments.deleting, false));

export const loadMoment = async (env: { DB: D1Database }, id: number) => {
	const [row] = await drizzle(env.DB)
		.select({ moment: moments, song: songs })
		.from(moments)
		.innerJoin(songs, eq(moments.songId, songs.id))
		.where(and(eq(moments.id, id), visible))
		.limit(1);
	return row ?? null;
};

export type MomentRow = NonNullable<Awaited<ReturnType<typeof loadMoment>>>;
