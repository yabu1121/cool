#!/bin/sh
grep -v -E '^(YOUTUBE_API_KEY|SLACK_WEBHOOK_URL)=' .dev.vars > .dev.vars.e2e 2>/dev/null || : > .dev.vars.e2e
CLOUDFLARE_ENV=e2e exec npx vite --port 5181 --strictPort
