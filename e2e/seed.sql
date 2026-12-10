INSERT OR IGNORE INTO songs (id, title, artist_id, artist_name, album_name, artwork_url, store_url, duration_ms, youtube_id) VALUES
('1648876333', 'ただ君に晴れ', '1250709916', 'ヨルシカ', '負け犬にアンコールはいらない', 'https://is1-ssl.mzstatic.com/image/thumb/Music122/v4/e3/e5/7a/e3e57a00-ed2d-69d6-bf00-347d7c37f3bd/PA00074572_0_90261_jacket.jpg/300x300bb.jpg', 'https://music.apple.com/jp/album/1648875799?i=1648876333', 198971, '-VKIqrvVOpo'),
('1402042897', 'マリーゴールド', '1165017710', 'あいみょん', 'マリーゴールド - Single', 'https://is1-ssl.mzstatic.com/image/thumb/Music125/v4/67/34/90/67349087-0609-2be4-4963-fd4682ae8c46/190295600341.jpg/300x300bb.jpg', 'https://music.apple.com/jp/album/1402042886?i=1402042897', 308107, '0xSiBpUdW4E');
INSERT INTO moments (song_id, seconds, end_seconds, kind, body, author_name, agrees, edit_token)
SELECT '1648876333', 64, 103, 'lyrics', '', '名無し', 0, 'seed' WHERE NOT EXISTS (SELECT 1 FROM moments);
