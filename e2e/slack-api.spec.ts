import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { createServer, type Server } from "node:http";
import { expect, test } from "./fixtures";

// 書き込みの回数の上限にほかのテストの分が混ざらないように、このファイルは別の回線として送る
test.use({ extraHTTPHeaders: { "CF-Connecting-IP": `10.32.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}` } });

// API だけを確かめる（幅によらないので、スマホの方だけで流す）
test.beforeEach(({ isMobile }) => test.skip(!isMobile, "API なので1回だけ"));

// Slack の代わりの受け口。送り先は e2e/server.sh の SLACK_WEBHOOK_URL
const PORT = 5190;
let slack: Server;
let status = 200;
let received: string[] = [];

test.beforeAll(async () => {
	slack = createServer((req, res) => {
		let body = "";
		req.on("data", (chunk) => {
			body += chunk;
		});
		req.on("end", () => {
			if (status === 200) received.push((JSON.parse(body) as { text: string }).text);
			res.writeHead(status).end(status === 200 ? "ok" : "no_service");
		});
	});
	await new Promise<void>((resolve) => slack.listen(PORT, "127.0.0.1", resolve));
});

test.afterAll(async () => {
	await new Promise((resolve) => slack.close(resolve));
});

test.beforeEach(() => {
	status = 200;
	received = [];
});

const d1 = (command: string) =>
	(
		JSON.parse(execFileSync("npx", ["wrangler", "d1", "execute", "DB", "--local", "--json", "--command", command], { encoding: "utf8" })) as {
			results: { n: number }[];
		}[]
	)[0].results;

const waiting = (word: string) => d1(`SELECT count(*) AS n FROM slack_outbox WHERE text LIKE '%${word}%'`)[0].n;
const arrived = (word: string) => received.filter((t) => t.includes(word)).length;

test("a contact reaches Slack and leaves the outbox", async ({ request }) => {
	const word = randomUUID();
	expect((await request.post("/api/contact", { data: { body: `<!channel> ${word}`, replyTo: "a@example.com" } })).status()).toBe(201);
	await expect.poll(() => arrived(word)).toBe(1);
	expect(received[0]).toContain("&lt;!channel&gt;");
	await expect.poll(() => waiting(word)).toBe(0);
});

test("a contact Slack refused is kept and sent once by the cron", async ({ request }) => {
	const word = randomUUID();
	status = 404;
	expect((await request.post("/api/contact", { data: { body: word } })).status()).toBe(201);
	await request.get("/cdn-cgi/handler/scheduled");
	expect(waiting(word)).toBe(1);

	status = 200;
	d1(`UPDATE slack_outbox SET created_at = created_at - 120 WHERE text LIKE '%${word}%'`);
	expect((await request.get("/cdn-cgi/handler/scheduled")).status()).toBe(200);
	await expect.poll(() => arrived(word)).toBe(1);
	await expect.poll(() => waiting(word)).toBe(0);

	await request.get("/cdn-cgi/handler/scheduled");
	expect(arrived(word)).toBe(1);
});
