# cool のロゴと画像

| ファイル                     | 使いどころ                                                                                                |
| ---------------------------- | --------------------------------------------------------------------------------------------------------- |
| cool-logo.svg / .png         | ロゴ（波線と cool、o がレコード）。白や明るい背景に                                                       |
| cool-logo-on-dark.svg / .png | 暗い背景に                                                                                                |
| cool-mark.svg                | 印だけ（アイコン・ファビコンと同じ）                                                                      |
| cool-og.png                  | 横長 1200×630。紹介・共有カード（サイトの og.png と同じ）                                                 |
| cool-square.png              | 正方形 1080×1080。SNS のプロフィールや紹介に                                                              |
| cool-app-icon.png            | iOS アプリのアイコン 1024×1024。空色の背景に白い波線と、右下にはみ出す大きなレコード（app-icon.py の 07） |

- SVG の文字は Quicksand Bold を図形にしてあるので、フォントがなくても同じ形で出る
- 作り直すときは `node brand/make-logo.mjs <出力先> public/favicon.svg`（fonts/Quicksand.ttf を Google Fonts から取って同じ階層に置く。opentype.js が要る）
- 色：空色 #7CC6EE / #BFE3F6 / #64AFDD、紺 #2A323D、黄 #FFD84D。字は Zen Maru Gothic と Quicksand
- アプリの中のアイコンは public/icons、切り抜きごと・曲ごとの共有カードはサーバー（src/worker/share.ts）がその場で作る
- 紹介用の2枚（cool-og.png、cool-square.png）は intro.py で HTML を作り、render.mjs（Playwright）で書き出す。fonts/ に Quicksand.ttf と Zen+Maru+Gothic.ttf を置き、out/cool-logo.svg を作ってから実行
