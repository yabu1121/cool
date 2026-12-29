#!/bin/sh
grep -v -E '^(YOUTUBE_API_KEY|SLACK_WEBHOOK_URL)=' .dev.vars > .dev.vars.e2e 2>/dev/null || : > .dev.vars.e2e
# ログインした人のテスト（e2e/login.ts）のために、鍵がなければ E2E だけの鍵を置く（CI には .dev.vars がない）
grep -q '^BETTER_AUTH_SECRET=' .dev.vars.e2e || echo 'BETTER_AUTH_SECRET=e2e-only-secret-not-for-production-0000' >> .dev.vars.e2e
# 審査用のログイン（e2e/review-login.spec.ts）。本物の値はテストに使わない
grep -v -E '^REVIEW_(EMAIL|PASSWORD)=' .dev.vars.e2e > .dev.vars.e2e.tmp && mv .dev.vars.e2e.tmp .dev.vars.e2e
printf 'REVIEW_EMAIL=review@example.com\nREVIEW_PASSWORD=e2e-review-password-0000\n' >> .dev.vars.e2e
# 運営への知らせ（e2e/slack-api.spec.ts）。本物の Slack には送らず、テストが立てる受け口に送る
echo 'SLACK_WEBHOOK_URL=http://127.0.0.1:5190/slack' >> .dev.vars.e2e
CLOUDFLARE_ENV=e2e exec npx vite --port 5181 --strictPort
