import { Link } from "react-router";

const PrivacyPage = () => (
	<div className="wrap">
		<article className="card doc boom">
			<h1>プライバシーポリシー</h1>
			<p className="sub">2026年12月10日 制定・2026年12月12日 改定（アクセス解析の送り先を追加）</p>
			<p>cool（以下「本サービス」）は、利用者の情報を次のとおり扱います。本サービスはログインしなくても使えます。ログインは任意です。</p>

			<h2>1. 取得する情報</h2>
			<ul>
				<li>
					<b>投稿の内容</b>：曲、切り抜いた区間、種類、一言、投稿日時
				</li>
				<li>
					<b>リアクション・通報</b>：どの投稿にどの種類のリアクションや通報をしたか
				</li>
				<li>
					<b>端末 ID</b>
					：ブラウザの中でランダムに作る文字列です。同じ投稿へのリアクションを1回にするため、また「見えなくする」機能のために使います。投稿には、端末 ID
					をそのまま保存せず、元に戻せない形に変えた値を保存します。
				</li>
				<li>
					<b>問い合わせ</b>：問い合わせの内容と、任意で書かれた連絡先。運営者が気づけるよう、同じ内容を運営者の Slack にも送ります
				</li>
				<li>
					<b>ログインした場合</b>：Google
					アカウントの名前、メールアドレス、プロフィール画像。ログインした端末の投稿とリアクションを、そのアカウントにひも付けます。
				</li>
				<li>
					<b>IP アドレス</b>：連続投稿を防ぐために一時的に使います。保存はしません。
				</li>
				<li>
					<b>動作の記録</b>：不具合の調査のため、アクセスの日時・URL などの記録を、ホスティング先（Cloudflare）に一定期間保存することがあります。
				</li>
			</ul>

			<h2>2. ブラウザに保存する情報</h2>
			<p>
				ログインした場合だけ、ログインの状態を保つための Cookie
				を使います。そのほかに、次の情報を利用者のブラウザ（localStorage）に保存します。ブラウザのデータを消すと、これらも消えます。
			</p>
			<ul>
				<li>端末 ID</li>
				<li>自分の投稿を編集・削除するための鍵</li>
				<li>自分がしたリアクション、見えなくした人、通報した投稿</li>
			</ul>

			<h2>3. 使う目的</h2>
			<ul>
				<li>本サービスの提供（投稿・リアクション・ランキング・コレクションの表示）</li>
				<li>ログインした方が、別の端末でもコレクションや自分の投稿を使えるようにするため</li>
				<li>不正利用や迷惑行為への対応</li>
				<li>問い合わせへの返信</li>
				<li>不具合の調査と改善</li>
			</ul>

			<h2>4. 外部のサービスと外部送信</h2>
			<p>本サービスは次の外部サービスを使っており、利用者のブラウザから各社に通信が発生します。各社での情報の扱いは、それぞれのポリシーに従います。</p>
			<ul>
				<li>
					<b>YouTube（Google）</b>：曲の再生。YouTube API サービスを使っています。ログインには Google アカウントを使います。
					<a href="https://policies.google.com/privacy" target="_blank" rel="noopener noreferrer">
						Google プライバシーポリシー
					</a>
				</li>
				<li>
					<b>Google Fonts</b>：文字の表示
				</li>
				<li>
					<b>Apple（iTunes Search API）</b>：曲の情報とジャケット画像
				</li>
				<li>
					<b>Cloudflare</b>：本サービスのホスティングとデータの保存
				</li>
			</ul>
			<p>本サービスのページを開くと、利用者のブラウザから次の送り先に情報が送られます。</p>
			<div className="doc-table">
				<table>
					<thead>
						<tr>
							<th>送り先</th>
							<th>送られる情報</th>
							<th>目的</th>
						</tr>
					</thead>
					<tbody>
						<tr>
							<td data-label="送り先">Google（YouTube）</td>
							<td data-label="送られる情報">IP アドレス、ブラウザの種類、見ている動画、再生の状態、YouTube の Cookie</td>
							<td data-label="目的">動画の再生</td>
						</tr>
						<tr>
							<td data-label="送り先">Google（Google Fonts）</td>
							<td data-label="送られる情報">IP アドレス、ブラウザの種類</td>
							<td data-label="目的">文字の表示</td>
						</tr>
						<tr>
							<td data-label="送り先">Apple（iTunes Search API・画像の配信）</td>
							<td data-label="送られる情報">IP アドレス、ブラウザの種類、検索した言葉、曲の ID</td>
							<td data-label="目的">曲の検索、曲の情報とジャケット画像の表示</td>
						</tr>
						<tr>
							<td data-label="送り先">Cloudflare（Web Analytics）</td>
							<td data-label="送られる情報">見ているページの URL、どこから来たか、ブラウザの種類、ページの読み込みの速さ（Cookie は使いません）</td>
							<td data-label="目的">訪問者の数と、よく見られるページを知るため</td>
						</tr>
						<tr>
							<td data-label="送り先">Google（ログイン）</td>
							<td data-label="送られる情報">ログインの手続きに必要な情報（ログインを選んだときだけ）</td>
							<td data-label="目的">Google アカウントでのログイン</td>
						</tr>
						<tr>
							<td data-label="送り先">Slack（運営者への通知）</td>
							<td data-label="送られる情報">問い合わせの内容と、書かれた連絡先（サーバーから送る）</td>
							<td data-label="目的">問い合わせに気づいて返事をするため</td>
						</tr>
						<tr>
							<td data-label="送り先">X・LINE</td>
							<td data-label="送られる情報">共有する切り抜きの URL と文（送るを押したときだけ）</td>
							<td data-label="目的">切り抜きの共有</td>
						</tr>
					</tbody>
				</table>
			</div>
			<p>広告や、利用状況を分析するツールは使っていません。</p>

			<h2>5. 第三者への提供</h2>
			<p>法令に基づく場合を除き、取得した情報を本人の同意なく第三者に提供しません。投稿は公開されるため、だれでも見ることができます。</p>

			<h2>6. 削除</h2>
			<p>
				アカウントは、ログインした状態で「その他」→「アカウントを削除」から、いつでも自分で削除できます。申し込むとすぐにログアウトし、切り抜きは見えなくなります。3日後に、アカウントとログインの記録、そのアカウントのリアクション・切り抜き・コレクションがすべて消え、元に戻せません。3日のうちに同じアカウントでログインすれば、取り消せます。
			</p>
			<p>
				自分の投稿は、投稿した端末から削除できます。端末を変えた場合など、自分で削除できないときは
				<Link to="/settings#contact">問い合わせフォーム</Link>からご連絡ください。
			</p>

			<h2>7. 変更</h2>
			<p>本ポリシーは、必要に応じて変更します。変更後の内容は、本サービス上に表示した時点から効力を持ちます。</p>

			<h2>8. 運営者と問い合わせ</h2>
			<p>
				運営者：
				<a href="https://y4bu.net" target="_blank" rel="noopener noreferrer">
					那須隼人
				</a>
			</p>
			<p>
				本ポリシーについての問い合わせは、<Link to="/settings#contact">問い合わせフォーム</Link>からお願いします。
			</p>
		</article>
	</div>
);

export default PrivacyPage;
