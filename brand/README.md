# morceau（モルソ）のロゴと画像

| ファイル                               | 使いどころ                                                                                                |
| -------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| morceau-logo.svg / .png                | ロゴ（「o」から黄色いひとかけらが離れ、「c」がレコード）。白や明るい背景に                                |
| morceau-logo-on-sky.svg                | 空色の背景に                                                                                              |
| morceau-logo-on-dark.svg / .png        | 暗い背景に                                                                                                |
| morceau-logo-small.svg / -small-on-sky | 小さく出すとき（サイトの左上、共有カードの札）。線が太い                                                  |
| cool-mark.svg                          | 印だけ（アイコン・ファビコンと同じ）                                                                      |
| morceau-og.png                         | 横長 1200×630。紹介・共有カード（サイトの og.png と同じ）                                                 |
| morceau-square.png                     | 正方形 1080×1080。SNS のプロフィールや紹介に                                                              |
| cool-app-icon.png                      | iOS アプリのアイコン 1024×1024。空色の背景に白い波線と、右下にはみ出す大きなレコード（app-icon.py の 07） |

- アイコン（cool-mark.svg・cool-app-icon.png）は、cool から名前を変えたあともそのまま使う
- ロゴは書体を使わず線で描いてある。作り直すときは `node brand/make-logo.mjs`
- 色：空色 #7CC6EE / #BFE3F6 / #64AFDD、紺 #2A323D、黄 #FFD84D。字は Zen Maru Gothic と Quicksand
- アプリの中のアイコンは public/icons、切り抜きごと・曲ごとの共有カードはサーバー（src/worker/share.ts）がその場で作る
- 紹介用の2枚（morceau-og.png、morceau-square.png）は intro.py で HTML を作り、render.mjs（Playwright）で書き出す。fonts/ に Quicksand.ttf と Zen+Maru+Gothic.ttf を置き、out/ に morceau-logo.svg を置いてから実行
