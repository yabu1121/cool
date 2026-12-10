# cool

## 何をするアプリか
曲の中のカッケー区間を、聴きながらタップ2回で**切り抜いて**共有する。投稿は「切り抜き」。カッケーギターソロ、カッケーベース、カッケードラム、刺さる歌詞、声、イントロ、リフ。

## 誰のためか
16〜24歳くらいの、サブスクで聴き、ライブに行き、推しがいて、友達と音楽の話をする人。楽器を弾く人の目線も入れる。

## 決めごと
- 単位は「曲の中の区間（1〜60秒）」。曲全体の感想やライブの記録は作らない
- 投稿は公開。ログインなし・名前なしの匿名。一言はなくても刻める
- 歌詞の文字は載せない（JASRAC・NexTone の許諾が要る）。歌詞は時刻で指す
- 曲の一覧とジャケ写は iTunes Search API。ジャケ写は Apple Music へのリンクと一緒に出す
- 再生は YouTube の公式埋め込み。動画は隠さない（最低 200×200px、音だけ切り離さない）
- 曲ごとの動画は1本。刻まれたあとは差し替えない（区間の秒がずれるため）

## 入り方（どこで聴いているかで3つ）
1. YouTube で聴いている → リンクを検索欄に貼る。oEmbed で動画タイトルを取り、曲の候補から1タップで選ぶ。`?t=` があればその秒から
2. cool で聴く → 曲名で探す。`YOUTUBE_API_KEY` があれば動画を自動で探して保存（曲ごとに最初の1回だけ）。ないときはリンクを貼る欄を出す
3. 別のアプリで聴いていた → `2:14` と打って刻む

## 刻み方（カード）
- 動画の下にジャケ写・曲名・時間のバーを並べたカード
- 「カッケーところでタップ」で始まり、もう一回タップで終わり。始まりは反応の遅れぶん1秒前にずらす。2秒以内に2回押したら10秒、60秒たったら自動で終わる
- 終わりを決めるとその区間がくり返し流れる。バーの枠をずらすか、始まり・終わりを ±1秒で直す
- 種類を押した時点で投稿。一言はあとから足せる（投稿した端末に鍵を残す）
- 近く（±3秒）に人の区間があれば、その場でいいねできる

## 画面
- 上のメニュー：新着（みんなの投稿と続けて再生）／曲（刻まれた曲の一覧、新しい・よく刻まれた・種類で絞る）／ランキング
- 右下の「＋ 刻む」から投稿ページ（曲名か YouTube のリンク＋手順3つ）
- 曲のページ：0:00 から流す。手順（再生→始まり→終わり→種類）の今いる段を色で出す
- 刻んだあと：「この瞬間を送る」を大きく、「この曲でもう1つ」「ほかの曲を刻む」

## 送る
`/songs/:id?t=開始&e=終わり`。開くとその区間だけがくり返し流れる。「続きも聴く」でくり返しを止める。送り方は X・LINE・リンクのコピー・端末の共有メニュー。

## いいねとランキング
- 各投稿に ♡ いいね。もう一度押すと取り消し。端末ごとに1回（端末IDを localStorage に持つ）、自分の投稿には押せない
- いいねは押した日時を1件ずつ残す（likes 表）。だから期間で数え直せる
- ランキングは 期間（今週＝月曜0時 JST から／今月＝1日0時 JST から／全期間）× 単位（瞬間／曲）× 種類 で切り替え
  - 瞬間：その期間に付いたいいねの数
  - 曲：その期間に刻まれた数＋付いたいいねの数
- 続けて再生のバーからもいいねできる

## 荒らし対策と問い合わせ
- Cloudflare の Rate Limiting（wrangler.json の ratelimits）。IP ごとに、書き込み全体は1分20回、投稿と問い合わせは1分6回。超えたら 429
- 「見えなくする」：投稿に端末IDのハッシュ（author_key）を付け、見る側の端末で非表示にする。下の帯から全部戻せる
- 問い合わせ：/contact から送ると D1 の contacts に入り、/admin で読む・対応済みにする

## 通報
- 各投稿に「通報」（関係ない内容／悪口・嫌がらせ／歌詞の書き写し／宣伝・スパム／その他）。同じ端末からは1回
- 3件で自動的に非表示
- `/admin` で通報の一覧と、非表示・戻すの切り替え。鍵は `.dev.vars` の `ADMIN_TOKEN`

## 自動再生
音つきで再生を試し、ブラウザに止められたら音を消して流し、「タップで音を出す」を出す。

## まだ決めていないこと
- 通報が来たときの知らせ（今は /admin を見に行く）
- ログインは入れない方針。いいねの重複は端末IDで止めているだけ（ブラウザのデータを消すと押し直せる）
- 荒らし対策、刻まれたあとに動画が消えたときの直し方
- Apple の公式バッジ画像への差し替え
- App Store 版（Expo）

## 見た目（v4 空のレコード）
- デザインの正：claude.ai の Design キャンバス「cool UI」のページ「v4 空のレコード（動く）」
- 空の水色・グレー・紺の文字、差し色は黄色。字は Zen Maru Gothic と Quicksand（明朝・縦書き・飾りの言葉は使わない）
- 曲は回るレコード（src/react-app/ui/Dial.tsx）。外の輪に切り抜きの弧（自分=黄、みんな=水色）、中のジャケ写だけ回る。最初の3秒でゆっくり回り始める
- 背景の雲がゆっくり流れる。カードはドカンと出る（.boom）。視差効果を減らす設定では止める
- スマホは下のメニュー（真ん中が「切り抜く」）、PC は左の帯

## リアクション
- いいねの代わりに4種類：カッケー！／シミル〜／アガる！／トリハダ。likes 表に kind を持つ（端末ID×種類で1回）
- 画面全体の演出は最初の実装では入れない（ボタン内の動きだけ）

## 画面
- / フィード（1件ずつ縦スクロール、表示中の1件だけ YouTube を置いて区間をくり返す、「次の切り抜き」ボタン）
- /songs 曲を探す、/songs/:id 曲のページ（切り抜く）、/ranking、/me コレクション（ジャケ写を月ごと）、/post 切り抜く入口、/c/:id 届いた切り抜き、/settings その他、/admin 管理

## ログイン（任意）
- Better Auth（Google）。src/worker/auth.ts、テーブルは user / session / account / verification（src/worker/db/auth-schema.ts）
- ログインすると POST /api/me/claim で、その端末のリアクション（likes.device_id を user:<id> に）と切り抜き（author_key が一致するもの）をアカウントにひも付ける
- ログイン中のリアクションは user:<id> 単位で1回。自分の切り抜きはログインしていれば別の端末からも削除できる
- 必要な秘密情報：BETTER_AUTH_SECRET、BETTER_AUTH_URL、GOOGLE_CLIENT_ID、GOOGLE_CLIENT_SECRET。Google Cloud の OAuth クライアント「cool web」のリダイレクト URI に、本番の URL（https://<本番ドメイン>/api/auth/callback/google）も足す
- wrangler.json の assets.run_worker_first に "/api/*"（ないと Google から戻るページ移動に index.html が返ってログインが動かない）
- authorKey を持たない古い切り抜き（端末ID導入前のもの）はひも付けられない

## 本番
- URL：https://cool.y4bu.net（Cloudflare Workers の独自ドメイン。workers.dev とプレビュー URL は閉じている）
- D1：本番の DB 名は cool。移行は `npx wrangler d1 migrations apply DB --remote`
- 秘密情報：`wrangler secret put` で YOUTUBE_API_KEY / ADMIN_TOKEN / GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET / BETTER_AUTH_SECRET（本番用に別の値）/ BETTER_AUTH_URL
- 公開の手順：`npm run build && npx wrangler deploy`（build しないと wrangler.json の変更が反映されない）
- 曲の検索と曲情報は、ブラウザから itunes.apple.com に直接送る。Cloudflare の共有 IP は Apple に 429 で断られるため。ブラウザから受け取った曲情報は verified=false で保存し、開くたびにサーバーが Apple で確かめ直す
- Google の OAuth アプリは本番公開済み（同意画面にサポート用メールが表示される）

## E2E
- `npm run e2e`：手元の開発サーバー（ローカルの D1）に、スマホ幅 390px とパソコン幅 1440px で当てる。全ページの横はみ出し・ボタンの重なり・下のナビに最後のボタンが隠れないか・コンソールのエラーと、曲を探す→時間で区間→投稿→リアクション→削除の流れ
- YouTube のプレーヤーはテストの中だけ偽物に差し替える（ヘッドレスでは再生できないことがあり結果がぶれるため）。本物の再生は Chrome で目で確かめる
- 画面の写真は e2e/.shots に出る。投稿の流れで作ったデータは最後に消す
- 本番と同じヘッダー（public/_headers の CSP など）で試すときは、`npx vite preview --port 5180` を立ててから `E2E_BASE_URL=http://localhost:5180 npx playwright test`

## 画像と SEO・AEO
- ロゴと紹介用の画像は brand/（README あり）。アイコンは public/icons と favicon、manifest.webmanifest
- 共有カード：サイト全体は public/og.png。切り抜きは /og/c/<番号>.png、曲は /og/s/<番号>.png を src/worker/share.ts がその場で作り、Cache API に7日置く（workers-og。フォントは Google Fonts から使う文字だけ取る）
- /c/<番号> と /songs/<番号> は、サーバーが index.html の title・説明・canonical・og を書き換え、JSON-LD（CreativeWork / MusicRecording）と noscript の説明を足して返す。ない切り抜きは 404
- /sitemap.xml はサーバーが作る（固定ページ＋切り抜きのある曲＋切り抜き、それぞれ最大5000）。robots.txt と llms.txt は public/
