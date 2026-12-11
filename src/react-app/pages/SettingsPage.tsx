import { useEffect, useState, type FormEvent } from "react";
import { Link, useLocation } from "react-router";
import { api } from "../api";
import Account from "../ui/Account";
import Consent from "../ui/Consent";
import { useAgreed } from "../ui/agreements";
import { autoNext, blockedAuthors } from "../ui/store";

const SettingsPage = () => {
	const agreedPrivacy = useAgreed("privacy");
	const blocked = blockedAuthors.use();
	const advance = autoNext.use();
	const [body, setBody] = useState("");
	const [replyTo, setReplyTo] = useState("");
	const [state, setState] = useState<"idle" | "sending" | "sent">("idle");
	const [error, setError] = useState<string | null>(null);
	const { hash } = useLocation();

	useEffect(() => {
		if (hash === "#contact" || hash === "#account") document.getElementById(hash.slice(1))?.scrollIntoView({ behavior: "smooth" });
	}, [hash]);

	const submit = async (e: FormEvent) => {
		e.preventDefault();
		setState("sending");
		setError(null);
		try {
			await api.contact(body, replyTo);
			setState("sent");
		} catch (err) {
			setError((err as Error).message);
			setState("idle");
		}
	};

	return (
		<div className="wrap stack" style={{ maxWidth: 760 }}>
			<div className="page-head">
				<h1 className="page-title">その他</h1>
			</div>

			<section id="account" className="card stack boom" style={{ scrollMarginTop: 20 }}>
				<h2 className="section-title">アカウント</h2>
				<Account />
			</section>

			<section className="card row boom" style={{ justifyContent: "space-between" }}>
				<div>
					<h2 className="section-title">フィードの自動送り</h2>
					<p className="muted" style={{ margin: "2px 0 0" }}>
						{advance ? "流し終えたら次の切り抜きへ進みます" : "同じ切り抜きをくり返します"}
					</p>
				</div>
				<button type="button" className="btn small" role="switch" aria-checked={advance} aria-label="フィードの自動送り" onClick={() => autoNext.set(!advance)}>
					{advance ? "オン" : "オフ"}
				</button>
			</section>

			<section className="card row boom" style={{ justifyContent: "space-between" }}>
				<div>
					<h2 className="section-title">見えなくした人</h2>
					<p className="muted" style={{ margin: "2px 0 0" }}>
						{blocked.length > 0 ? `${blocked.length}人の切り抜きを見えなくしています` : "いません"}
					</p>
				</div>
				<button type="button" className="btn small" disabled={blocked.length === 0} onClick={() => blockedAuthors.clear()}>
					全部戻す
				</button>
			</section>

			<section id="contact" className="card boom" style={{ animationDelay: "0.08s", scrollMarginTop: 20 }}>
				<h2 className="section-title">問い合わせ</h2>
				{state === "sent" ? (
					<p style={{ fontWeight: 700 }}>送りました</p>
				) : (
					<form className="stack" style={{ marginTop: 10 }} onSubmit={submit}>
						<p className="muted" style={{ margin: 0 }}>
							不具合や投稿についての連絡はこちら。
						</p>
						<label className="field">
							内容
							<textarea className="textarea" rows={5} maxLength={1000} value={body} onChange={(e) => setBody(e.target.value)} required />
						</label>
						<label className="field">
							返事がほしいときの連絡先（なくてもいい）
							<input className="input" maxLength={100} placeholder="メールアドレスや X の ID" value={replyTo} onChange={(e) => setReplyTo(e.target.value)} />
						</label>
						{error && <p className="error">{error}</p>}
						<Consent scope="privacy" left />
						<button type="submit" className="btn dark" style={{ alignSelf: "flex-start" }} disabled={state === "sending" || !agreedPrivacy}>
							{state === "sending" ? "送っています…" : "送る"}
						</button>
					</form>
				)}
			</section>

			<section className="card boom" style={{ animationDelay: "0.16s" }}>
				<h2 className="section-title">cool について</h2>
				<ul className="muted" style={{ margin: "8px 0 0", paddingLeft: 18, lineHeight: 1.9 }}>
					<li>再生は YouTube の埋め込み</li>
					<li>曲の情報とジャケット画像は Apple から</li>
					<li>歌詞は載せていません</li>
					<li>ログインなしでも使えます</li>
				</ul>
				<div className="legal-links" style={{ marginTop: 14 }}>
					<Link to="/terms">利用規約</Link>
					<Link to="/privacy">プライバシーポリシー</Link>
					<a href="https://www.youtube.com/t/terms" target="_blank" rel="noopener noreferrer">
						YouTube 利用規約
					</a>
				</div>
			</section>
		</div>
	);
};

export default SettingsPage;
