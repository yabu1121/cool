import { asc, eq, lte } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";
import { slackOutbox } from "./db/schema";

// 運営への知らせを Slack に送る。先に D1 へ置き、届いたら消す。届かなかったものは毎時の cron が送り直す

type SlackEnv = Env & {
	SLACK_WEBHOOK_URL?: string;
};

type Context = {
	env: SlackEnv;
	executionCtx: { waitUntil: (p: Promise<unknown>) => void };
};

const db = (env: Env) => drizzle(env.DB);

const TIMEOUT_MS = 10_000;
// 置いた直後のものは、その場で送っている最中かもしれないので cron では触らない（二重に届くのを防ぐ）
const RETRY_AFTER_MS = 60_000;
const RETRY_PER_RUN = 20;

// Slack の書式に使う記号を、ただの文字として送る
export const slackText = (v: string) => v.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

const post = async (env: SlackEnv, text: string) => {
	const hook = env.SLACK_WEBHOOK_URL?.trim();
	if (!hook) throw new Error("SLACK_WEBHOOK_URL is not set");
	const res = await fetch(hook, {
		method: "POST",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify({ text, unfurl_links: false, unfurl_media: false }),
		signal: AbortSignal.timeout(TIMEOUT_MS),
	});
	// 送り先が無効でも fetch は失敗しない。Slack の返事（no_service など）まで見る
	if (!res.ok) throw new Error(`Slack returned ${res.status}: ${(await res.text()).slice(0, 100)}`);
};

const deliver = async (env: SlackEnv, row: { id: number; text: string }) => {
	try {
		await post(env, row.text);
	} catch (e) {
		console.error("slack", row.id, String(e));
		return;
	}
	await db(env).delete(slackOutbox).where(eq(slackOutbox.id, row.id));
};

export const notifySlack = async (c: Context, text: string) => {
	try {
		const [row] = await db(c.env).insert(slackOutbox).values({ text }).returning({ id: slackOutbox.id, text: slackOutbox.text });
		c.executionCtx.waitUntil(deliver(c.env, row).catch((e) => console.error("slack", String(e))));
	} catch (e) {
		// 置けなくても、問い合わせや報告そのものは失敗にしない。1回だけ直接送る
		console.error("slack outbox", String(e));
		c.executionCtx.waitUntil(post(c.env, text).catch((err) => console.error("slack", String(err))));
	}
};

export const retrySlack = async (env: SlackEnv) => {
	const rows = await db(env)
		.select({ id: slackOutbox.id, text: slackOutbox.text })
		.from(slackOutbox)
		.where(lte(slackOutbox.createdAt, new Date(Date.now() - RETRY_AFTER_MS)))
		.orderBy(asc(slackOutbox.id))
		.limit(RETRY_PER_RUN);
	// 届かないものが1つあっても、残りは送る
	for (const row of rows) await deliver(env, row);
};
