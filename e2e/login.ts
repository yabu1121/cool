import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";

// ログインした人を作る（ローカルの D1 に user と session を入れる）。返す token を Authorization: Bearer で送るとログインした扱いになる
export const makeUser = () => {
	const id = `e2e-${randomUUID()}`;
	const token = randomUUID().replace(/-/g, "");
	const now = Math.floor(Date.now() / 1000);
	const sql = [
		`INSERT INTO user (id, name, email, email_verified, created_at, updated_at) VALUES ('${id}', 'テスト', '${id}@example.com', 1, ${now}, ${now});`,
		`INSERT INTO session (id, expires_at, token, created_at, updated_at, user_id) VALUES ('${randomUUID()}', ${now + 86400}, '${token}', ${now}, ${now}, '${id}');`,
	].join(" ");
	execFileSync("npx", ["wrangler", "d1", "execute", "DB", "--local", "--command", sql], { stdio: "ignore" });
	return { id, token, headers: { Authorization: `Bearer ${token}` } };
};
