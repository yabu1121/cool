---
theme: default
colorSchema: light
title: cool のアーキテクチャ
draft: true
titleTemplate: "%s"
transition: fade
mdc: true
lineNumbers: false
drawings:
  persist: false
hideInToc: true
fonts:
  sans: "Inter, Hiragino Sans, Noto Sans JP"
  mono: "Geist Mono, JetBrains Mono, SF Mono, Menlo"
  local: ["Inter", "Hiragino Sans", "Noto Sans JP", "Geist Mono", "JetBrains Mono", "SF Mono", "Menlo"]
layout: default
---

<!--
================================================================
 全体の構成
================================================================
 Workers 1 つが、画面（React のビルド）と API と共有カードを全部返す。
 ・/api/* と /c/* /songs/* /og/* /sitemap.xml は Worker が先に受ける。それ以外は静的ファイル
 ・D1 に曲・切り抜き・リアクション・通報・問い合わせ・ログインの表
 ・Cache API に共有カードの画像と曲情報を置く
 ・曲の検索と曲情報はブラウザから Apple に直接送る。Cloudflare の共有 IP は Apple に 429 で断られるため
   サーバーは受け取った曲情報を未確認として保存し、開かれるたびに Apple で確かめ直す
 ・連投の制限は Workers の Rate Limiting（書き込み 20 回／分、投稿 6 回／分）
 MEMO: ブラウザ → Apple の線は他の線と交差するので図に入れず、下の一行に書いた
================================================================
-->

# 全体の構成

<Arch :cols="13" :rows="5.1">
  <ArchGroup type="cloud" label="Cloudflare" sub="cool.y4bu.net" :x="2.3" :y="1.1" :w="6.6" :h="3.9" />

  <ArchNode id="user" icon="carbon:user-multiple" label="ブラウザ" sub="React・React Router" :x="0.8" :y="2.9" />
  <ArchNode id="workers" icon="cloudflare-workers-icon" label="Workers" sub="Hono・画面と API" :x="5.4" :y="2.9" />
  <ArchNode id="d1" icon="carbon:data-base" label="D1" sub="Drizzle・SQLite" :x="3.9" :y="4.1" />
  <ArchNode id="cache" icon="carbon:data-vis-4" label="Cache API" sub="共有カード・曲情報" :x="7.2" :y="4.1" />
  <ArchNode id="youtube" icon="youtube-icon" label="YouTube" sub="埋め込み再生・動画探し" labelPos="right" :x="10.1" :y="0.45" />
  <ArchNode id="google" icon="google-icon" label="Google" sub="ログイン・フォント" labelPos="right" :x="10.1" :y="1.7" />
  <ArchNode id="apple" icon="apple" label="iTunes Search API" sub="曲名・ジャケット" labelPos="right" :x="10.1" :y="2.9" />

  <ArchLink from="user" to="youtube" bend="v" label="IFrame Player" />
  <ArchLink from="user" to="workers" label="HTTPS" />
  <ArchLink from="workers" to="d1" bend="v" />
  <ArchLink from="workers" to="cache" bend="v" />
  <ArchLink from="workers" to="google" bend="v" label="OAuth" labelOn="last" />
  <ArchLink from="workers" to="apple" label="曲の確認" />
</Arch>

<div class="mt-2 u-16 u-muted">Workers 1 つが画面と API と共有カードを返す</div>
<div class="u-12 u-muted">曲の検索はブラウザから Apple に直接送り、サーバーはあとで確かめ直す</div>

---

hideInToc: true
---

<!--
================================================================
 切り抜きを送ったとき
================================================================
 X や LINE がリンク（/c/番号）を読みに来たときの流れ。
 ・/c/番号：index.html を静的ファイルから取り、HTMLRewriter で title・説明・canonical・og・JSON-LD を入れて返す
 ・/og/c/番号.png：satori で HTML を SVG に、resvg で PNG にする（workers-og）
   ジャケットは Apple の画像、字は Google Fonts から使う文字だけ取る
   できた画像は Cache API に 7 日置く。2 回目からはここから返す
 ・人がブラウザで開いたときは、同じ HTML の上で React が動いてその区間から再生する
================================================================
-->

# 切り抜きを送ったとき

<Arch :cols="13" :rows="5.0">
  <ArchGroup type="cloud" label="Cloudflare Workers" :x="2.3" :y="0.1" :w="7.0" :h="3.45" />

  <ArchNode id="sns" icon="carbon:chat" label="X・LINE" sub="リンクを読みに来る" :x="0.8" :y="1.05" />
  <ArchNode id="page" icon="cloudflare-workers-icon" label="/c/番号" sub="title・og・JSON-LD" :x="4.4" :y="1.05" />
  <ArchNode id="og" icon="cloudflare-workers-icon" label="/og/c/番号.png" sub="satori・resvg" :x="4.4" :y="2.65" />
  <ArchNode id="d1" icon="carbon:data-base" label="D1" sub="切り抜きと曲" :x="7.8" :y="1.05" />
  <ArchNode id="cache" icon="carbon:data-vis-4" label="Cache API" sub="7 日" :x="7.8" :y="2.65" />
  <ArchNode id="apple" icon="apple" label="Apple" sub="ジャケット" labelPos="right" :x="10.3" :y="4.0" />
  <ArchNode id="fonts" icon="google-fonts-icon" label="Google Fonts" sub="使う文字だけ" labelPos="right" :x="10.3" :y="4.75" />

  <ArchLink from="sns" to="page" label="HTML" />
  <ArchLink from="sns" to="og" bend="v" label="画像" labelOn="last" />
  <ArchLink from="page" to="d1" />
  <ArchLink from="og" to="cache" label="保存" />
  <ArchLink from="og" to="apple" bend="v" dashed label="初回だけ" labelOn="last" />
  <ArchLink from="og" to="fonts" bend="v" dashed />
</Arch>

<div class="mt-2 u-16 u-muted">カードは初回だけ作り、2 回目から Cache API が返す</div>
<div class="u-12 u-muted">ジャケットは Apple から、字は使う文字だけ Google Fonts から取る</div>
