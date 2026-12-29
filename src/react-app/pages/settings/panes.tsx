import { EyeOff, Megaphone, Repeat, SkipForward, Volume2 } from "lucide-react";
import { useState, type FormEvent } from "react";
import { api } from "../../api";
import { useCached } from "../../cache";
import Consent from "../../ui/Consent";
import { useAgreed } from "../../ui/agreements";
import { autoNext, blockedAuthors, repeatCount, soundOnStart } from "../../ui/store";
import FeedGuide from "../../ui/FeedGuide";
import { useWide } from "../../ui/useWide";
import WelcomeSteps from "../../ui/WelcomeSteps";
import { Group, PaneTitle, RowStatic } from "./parts";

const APP_STORE_URL = "https://apps.apple.com/jp/app/id6846746829";

export const NotifyPane = () => (
	<div className="stack">
		<PaneTitle>通知</PaneTitle>
		<section className="card row" style={{ alignItems: "flex-start", gap: 14 }}>
			<span className="srow-icon">
				<Megaphone size={16} aria-hidden="true" />
			</span>
			<div className="stack" style={{ gap: 4 }}>
				<p style={{ margin: 0, fontWeight: 700 }}>通知はアプリで届きます</p>
				<p className="sub small" style={{ margin: 0 }}>
					web では送らず、同じ内容を「お知らせ」に並べます。アイコンに赤い点が付きます。
				</p>
				<a href={APP_STORE_URL} target="_blank" rel="noopener noreferrer" style={{ fontWeight: 700, textDecoration: "underline" }}>
					iPhone アプリを入れる
				</a>
			</div>
		</section>
	</div>
);

const Switch = ({ on, label, onChange }: { on: boolean; label: string; onChange: (on: boolean) => void }) => (
	<button type="button" className="switch" role="switch" aria-checked={on} aria-label={label} onClick={() => onChange(!on)} />
);

export const PlayPane = () => {
	const advance = autoNext.use();
	const repeat = repeatCount.use();
	const sound = soundOnStart.use();
	return (
		<div className="stack">
			<PaneTitle>再生</PaneTitle>
			<Group title="フィード">
				<RowStatic icon={SkipForward} label={<Labeled title="自動送り" sub="流し終えたら次の切り抜きへ" />}>
					<Switch on={advance} label="自動送り" onChange={autoNext.set} />
				</RowStatic>
				<RowStatic icon={Repeat} label={<Labeled title="くり返し" sub="次へ進むまで" />}>
					<div className="seg small-seg" role="radiogroup" aria-label="くり返し">
						{([1, 2, 3] as const).map((n) => (
							<button
								key={n}
								type="button"
								role="radio"
								aria-checked={repeat === n}
								aria-pressed={repeat === n}
								disabled={!advance}
								onClick={() => repeatCount.set(n)}
							>
								{n}回
							</button>
						))}
					</div>
				</RowStatic>
			</Group>
			<Group title="音" note="ブラウザに止められたときは、音を消して始めます。">
				<RowStatic icon={Volume2} label="音を出して始める">
					<Switch on={sound} label="音を出して始める" onChange={soundOnStart.set} />
				</RowStatic>
			</Group>
		</div>
	);
};

const Labeled = ({ title, sub }: { title: string; sub: string }) => (
	<span className="stack" style={{ gap: 0 }}>
		<span>{title}</span>
		<span className="sub small" style={{ fontWeight: 500 }}>
			{sub}
		</span>
	</span>
);

export const HiddenPane = () => {
	const blocked = blockedAuthors.use();
	return (
		<div className="stack">
			<PaneTitle>見えなくした人</PaneTitle>
			<Group note="切り抜きの「…」から見えなくした人です。この端末だけに効きます。">
				<RowStatic icon={EyeOff} label={blocked.length > 0 ? `${blocked.length}人の切り抜きを見えなくしています` : "いません"}>
					<button type="button" className="btn small" disabled={blocked.length === 0} onClick={() => blockedAuthors.clear()}>
						全部戻す
					</button>
				</RowStatic>
			</Group>
		</div>
	);
};

export const HelpPane = () => {
	const wide = useWide();
	const [guiding, setGuiding] = useState(false);
	return (
		<div className="stack">
			<PaneTitle>使い方</PaneTitle>
			<section className="card stack">
				<WelcomeSteps />
				<button type="button" className="btn small" style={{ alignSelf: "flex-start" }} onClick={() => setGuiding(true)}>
					使い方ガイドを見る
				</button>
			</section>
			{guiding && <FeedGuide wide={wide} onClose={() => setGuiding(false)} />}
		</div>
	);
};

export const ContactPane = () => {
	const agreedPrivacy = useAgreed("privacy");
	const [body, setBody] = useState("");
	const [replyTo, setReplyTo] = useState("");
	const [state, setState] = useState<"idle" | "sending" | "sent">("idle");
	const [error, setError] = useState<string | null>(null);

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
		<div className="stack">
			<PaneTitle>問い合わせ</PaneTitle>
			<section className="card">
				{state === "sent" ? (
					<p style={{ fontWeight: 700, margin: 0 }}>送りました</p>
				) : (
					<form className="stack" onSubmit={submit}>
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
		</div>
	);
};

const monthOf = (iso: string) => {
	const d = new Date(iso);
	return `${d.getFullYear()}年${d.getMonth() + 1}月${d.getDate()}日`;
};

export const ReleasesPane = () => {
	const fetched = useCached("releases", api.releases);
	const list = fetched.data?.releases ?? null;
	return (
		<div className="stack">
			<PaneTitle>新しくなったこと</PaneTitle>
			{fetched.error && <p className="error">{fetched.error}</p>}
			{!list && !fetched.error && <p className="muted">読み込み中…</p>}
			{list && list.length === 0 && <p className="muted">まだありません。</p>}
			{list?.map((r) => (
				<section key={r.version} className="card stack release" style={{ gap: 8 }}>
					<div className="row" style={{ gap: 10, alignItems: "baseline", flexWrap: "wrap" }}>
						<span className="num release-version">{r.version}</span>
						<span className="title">{r.title}</span>
						<span className="sub small">{monthOf(r.publishedAt)}</span>
					</div>
					<ul className="release-items">
						{r.items.map((item) => (
							<li key={item}>{item}</li>
						))}
					</ul>
				</section>
			))}
		</div>
	);
};

const LICENSES: { name: string; what: string; href?: string }[] = [
	{ name: "YouTube 利用規約", what: "再生は YouTube の埋め込みです", href: "https://www.youtube.com/t/terms" },
	{ name: "Google プライバシーポリシー", what: "YouTube の埋め込みで使われます", href: "https://policies.google.com/privacy" },
	{ name: "Apple", what: "曲の情報とジャケット画像は Apple から借りています" },
	{ name: "Lucide（ISC）", what: "アイコン", href: "https://lucide.dev/license" },
	{ name: "Simple Icons（CC0）", what: "X と LINE のロゴ", href: "https://github.com/simple-icons/simple-icons" },
	{ name: "Zen Maru Gothic・Quicksand（SIL OFL）", what: "文字", href: "https://openfontlicense.org" },
];

export const LicensesPane = () => (
	<div className="stack">
		<PaneTitle>ライセンスとほかの規約</PaneTitle>
		<section className="card">
			<ul className="list">
				{LICENSES.map((l) => (
					<li key={l.name} style={{ padding: "10px 0" }}>
						{l.href ? (
							<a href={l.href} target="_blank" rel="noopener noreferrer" style={{ fontWeight: 700 }}>
								{l.name}
							</a>
						) : (
							<span style={{ fontWeight: 700 }}>{l.name}</span>
						)}
						<div className="sub small">{l.what}</div>
					</li>
				))}
			</ul>
			<p className="sub small" style={{ margin: "10px 0 0" }}>
				歌詞は載せていません。
			</p>
		</section>
	</div>
);
