import { expect, test } from "@playwright/test";
import { loginOrigin } from "../src/worker/auth";

// ブラウザを使わないので、1回だけ流す
test.beforeEach(({ isMobile }) => test.skip(!isMobile, "ドメインの判定なので1回だけ"));

const env = { BETTER_AUTH_URL: "https://cool.y4bu.net" } as Parameters<typeof loginOrigin>[0];

test("login returns to the domain it started on", () => {
	expect(loginOrigin(env, "https://morceau.y4bu.net/app/login?state=a")).toBe("https://morceau.y4bu.net");
	expect(loginOrigin(env, "https://cool.y4bu.net/api/auth/sign-in/social")).toBe("https://cool.y4bu.net");
});

test("login never returns to an unknown domain", () => {
	expect(loginOrigin(env, "https://morceau.y4bu.net.example.com/app/login")).toBe("https://cool.y4bu.net");
	expect(loginOrigin(env, "https://example.com/app/login?next=morceau.y4bu.net")).toBe("https://cool.y4bu.net");
});
