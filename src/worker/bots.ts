// 検索や AI の巡回・自動操作のブラウザが名乗る名前。Cubot は人が使うスマホの名前なので外す
const BOT_NAME = /(?<!cu)bot|crawl|spider|slurp|headless|lighthouse|inspectiontool|mediapartners|facebookexternalhit|python|curl|wget/i;

// クラウドやレンタルサーバーの回線（AS 番号）。家や携帯の回線は入らない（会社の VPN などで、人が通ることはまれにある）。
// iCloud プライベートリレーの出口（Cloudflare 13335・Akamai 36183・Fastly 54113）は、iPhone の人が通るので入れない
const SERVER_NETWORKS = new Set(
	Object.values({
		google: [15169, 396982],
		amazon: [14618, 16509],
		microsoft: [8075],
		oracle: [31898],
		alibaba: [37963, 45102],
		tencent: [45090, 132203],
		digitalocean: [14061],
		linode: [63949],
		vultr: [20473],
		ovh: [16276],
		hetzner: [24940, 212317, 213230],
		contabo: [51167],
		scaleway: [12876],
		leaseweb: [60781],
	}).flat(),
);

// 人ではなさそうな相手か。使われ方の記録だけに使い、ページや API は今までどおり返す
export const isBot = (userAgent: string | undefined, asn: unknown) =>
	!userAgent || BOT_NAME.test(userAgent) || (typeof asn === "number" && SERVER_NETWORKS.has(asn));
