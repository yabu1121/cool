# morceau（モルソ）

![morceau](brand/morceau-og.png)

旧 cool。リポジトリ・URL・バンドル ID・URL スキームは cool のまま。

曲の中のカッケー区間を、秒単位で切り抜いて共有する Web アプリ。

https://cool.y4bu.net

- 曲を探して、YouTube の埋め込みで聴きながら区間（1〜60 秒）を決め、種類（ギターソロ・ベース・声・イントロなど）を選んで投稿する
- フィードで、みんなの切り抜きをその区間だけくり返して聴く
- 4 種類のリアクション（カッケー！・シミル〜・アガる！・トリハダ）と、今週・今月・全期間のランキング
- 反応した切り抜きを、月ごとにジャケットで並べるコレクション
- 切り抜きのリンクを X や LINE に送ると、区間と種類の入ったカード（5枚の柄から1つ）が出て、開くとその区間から再生される
- 登録なしで使える。Google でログインすると、別の端末でも自分の切り抜きとコレクションが見られる

## アーキテクチャ

![全体の構成](docs/architecture/overview.png)

![切り抜きを送ったとき](docs/architecture/share-card.png)

図の元は [docs/architecture/slides.md](docs/architecture/slides.md)（Slidev）。

| 層         | 使っているもの                                                   |
| ---------- | ---------------------------------------------------------------- |
| 画面       | React 19・React Router・Vite                                     |
| サーバー   | Hono on Cloudflare Workers（静的ファイルも同じ Worker から配る） |
| DB         | Cloudflare D1（SQLite）・Drizzle ORM                             |
| ログイン   | Better Auth（Google）                                            |
| 外部       | YouTube IFrame Player API・YouTube Data API・iTunes Search API   |
| 共有カード | workers-og（satori と resvg）・Cloudflare R2・Cloudflare Queues  |
| テスト     | Playwright（スマホ幅とパソコン幅の E2E）                         |

### 決めたこと

- **曲の検索はブラウザから Apple に直接送る。** Cloudflare の共有 IP は iTunes Search API に 429 で断られるため。サーバーはブラウザから受け取った曲情報を未確認として保存し、曲が開かれるたびに Apple で確かめ直して上書きする。確かめは返事を待たせずに裏で行う（Cloudflare からは断られることが多く、待つと開くたびに数百ミリ秒かかるため）
- **共有カードは投稿されたときに1度だけ描き、R2 に置く。** 1枚描くのに CPU を300ミリ秒以上使い、頼まれるたびに描くと、続けて開かれたときに Worker の上限を超えてフィードまで落ちるため。描くのもカードを返すのも、フィードや API とは別の Worker（`cool-cards`、設定は `wrangler.cards.json`）が受け持つ。投稿されたら `cool` は Cloudflare Queues に番号を入れるだけで、`cool-cards` が1枚ずつ描き、失敗したら1分空けて3回までやり直す。置く名前に曲名や区間から作ったハッシュを入れ、曲名が直ったら描き直す。R2 にないときはその場で描いて置く。消した切り抜きのカードを出さないように、R2 にあっても先に D1 を見る。柄を変えて `CARD_VERSION` を上げたら、本番に出す前に `npm run cards:bake` で手元からまとめて描いておく。字は Google Fonts から使う文字だけ取るので、日本語のフォントを丸ごと Worker に入れない
- **共有カードにジャケットは使わない。** ジャケットは Apple の検索から借りているもので、cool の外（X など）に加工して出すと借りる条件から外れるため。柄は切り抜きの番号で5枚から決まり（`src/worker/cards.ts`。`/c/123?card=wave` のように `record`・`wave`・`cassette`・`dial`・`headphones` で選ぶこともできる）、柄を変えたら `CARD_VERSION` を上げて X などに取り直させる
- **切り抜きと曲のページは、サーバーが HTML を書き換えて返す。** SPA のままだと X や LINE が title や og を読めないため。HTMLRewriter で title・説明・canonical・og・JSON-LD を入れる
- **YouTube のプレーヤーは隠さない。** 規約どおり、タイトルとロゴは残し、字幕とマウスを乗せたときの操作だけ出さない
- **運営の操作は admin.y4bu.net でする。cool に管理の画面は置かない。** 画面に入口があると、URL が知られたときに叩かれるため。admin（Cloudflare Access の後ろ）がサーバーの中から `/api/admin/*` を `ADMIN_TOKEN` 付きで呼ぶ。自分の端末を使われ方に数えないときは、一度 `?notrack` を付けて開く
- **リアクションのお知らせは、付いたその場で届け、1つの切り抜きにつき未読は1件にまとめる。** まだ読まれていないお知らせがあれば数を足して一番上へ上げ、読んだ・消したあとに付いたら新しく1件作る。1時間ごとにまとめると遅れるうえ、cron が重なると2件でき、飛ぶと届かないため。取り消されても数は減らさない。ランキング（今週の切り抜き10位以内）は1週に1回。運営からのお知らせと新しくなったことは admin.y4bu.net で書く（新しくなったことを出すと、運営からにも1件流れる）
- **web ではブラウザ通知を出さない。** 届いたものはお知らせに並べ、設定の入口に赤い点を付けるだけ。通知はアプリで届ける
- **開発中は動画の音を消して始める。** vite の開発サーバーと E2E で、裏で音が鳴らないように。音つきで確かめるときは localStorage に `cool:dev-sound=1` を入れる

### 守り

- 書き込みは IP ごとに回数を制限（Workers Rate Limiting）し、別のサイトからの書き込みは断る
- ログインしていない人のリアクションは、同じ回線から同じ切り抜き・同じ種類に 1 回まで
- 通報は同じ人を 1 回と数え、違う 3 人から通報されたら自動で隠す
- 画面に CSP・埋め込み禁止などのヘッダー（`public/_headers`）

## フォルダ

```
src/react-app/   画面（pages/ がページ、ui/ が部品）
src/worker/      サーバー（index.ts が API、share.ts がページの書き換え、card-worker.ts が共有カードの Worker で cards.ts が絵、auth.ts がログイン）
src/worker/db/   Drizzle のスキーマ
drizzle/         D1 のマイグレーション
e2e/             Playwright のテスト
brand/           ロゴと紹介用の画像
docs/            仕様と図
```

## 動かす

```
npm install
npm run db:migrate   # ローカルの D1 に表を作る
npm run dev          # http://localhost:5173
npm run e2e          # E2E
npm run lint         # oxlint
npm run format       # oxfmt で整形
```

`.dev.vars` に `YOUTUBE_API_KEY`、`ADMIN_TOKEN`、`BETTER_AUTH_SECRET`、`BETTER_AUTH_URL`、`GOOGLE_CLIENT_ID`、`GOOGLE_CLIENT_SECRET` を置く。なくても動くが、動画の自動検索・管理用の API（admin.y4bu.net から呼ぶ）・ログインが使えない。web で Apple でサインインを出すには、さらに `APPLE_SERVICE_ID`・`APPLE_TEAM_ID`・`APPLE_KEY_ID`・`APPLE_PRIVATE_KEY`（.p8 の中身。改行は `\n` でもいい）を置く。アプリからの Apple でサインインは、これがなくても受けられる（確かめる相手はバンドル ID `net.y4bu.cool`）。

スキーマを変えたら `npm run db:generate` でマイグレーションを作り、`npm run db:migrate` で当てる。本番は `npm run build && npx wrangler deploy`。
