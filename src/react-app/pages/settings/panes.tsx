import { EyeOff, Repeat, SkipForward, Volume2 } from "lucide-react";
import { useState, type FormEvent } from "react";
import { api } from "../../api";
import Consent from "../../ui/Consent";
import { useAgreed } from "../../ui/agreements";
import { autoNext, blockedAuthors, repeatCount, soundOnStart } from "../../ui/store";
import { Group, PaneTitle, RowStatic } from "./parts";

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
