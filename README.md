# cool

曲のカッケー瞬間（ギターソロ、ベース、ドラム、刺さる歌詞、声、イントロ、リフ）を、秒単位で共有するアプリ。何を作るかは [docs/product.md](docs/product.md)。

## 技術
React（Vite）＋ React Router、Hono、Drizzle ORM、Cloudflare D1（SQLite）。曲の情報は iTunes Search API、再生は YouTube の公式埋め込み（IFrame Player API）。

## 動かす
```
npm install
npm run db:migrate   # ローカルの D1 にテーブルを作る
npm run dev          # http://localhost:5173
```

スキーマを変えたら `npm run db:generate` でマイグレーションを作り、`npm run db:migrate` で当てる。
