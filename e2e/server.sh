#!/bin/sh
grep -v -E '^(YOUTUBE_API_KEY|SLACK_WEBHOOK_URL)=' .dev.vars > .dev.vars.e2e 2>/dev/null || : > .dev.vars.e2e
# ログインした人のテスト（e2e/login.ts）のために、鍵がなければ E2E だけの鍵を置く（CI には .dev.vars がない）
grep -q '^BETTER_AUTH_SECRET=' .dev.vars.e2e || echo 'BETTER_AUTH_SECRET=e2e-only-secret-not-for-production-0000' >> .dev.vars.e2e
CLOUDFLARE_ENV=e2e exec npx vite --port 5181 --strictPort
