import { Disc3, Radio, Scissors, X } from "lucide-react";
import { useEffect, useRef, useSyncExternalStore } from "react";
import { closeWelcome as close, isWelcomeOpen, SEEN_KEY, subscribeWelcome } from "./welcomeStore";
import { Link } from "react-router";

export const WelcomeSteps = () => (
	<ul className="welcome-steps">
		<li className="rise" style={{ animationDelay: "0.12s" }}>
			<span className="srow-icon">
				<Radio size={16} aria-hidden="true" />
			</span>
			<span>
				<b>曲のカッケーところを、切り抜いて送り合う</b>
				<span className="sub small">ギターソロ、声、イントロ。1〜60秒の区間を、くり返し聴けます。</span>
			</span>
		</li>
		<li className="rise" style={{ animationDelay: "0.2s" }}>
			<span className="srow-icon">
				<Scissors size={16} aria-hidden="true" />
			</span>
			<span>
				<b>聴きながら、2回タップ</b>
				<span className="sub small">いいところで「ここから」、終わったら「ここまで」。種類を選ぶと投稿されます。</span>
			</span>
		</li>
	</ul>
);

const Welcome = () => {
	// 初めて来たときの案内。PC は真ん中に、スマホは下から、一度だけ出す。設定の「使い方」から、もう一度出せる
	const shown = useSyncExternalStore(subscribeWelcome, isWelcomeOpen);
	const dialog = useRef<HTMLDialogElement>(null);

	// 見せたら、もう出さない（閉じずにページを移っても、次は出さない）
	useEffect(() => {
		if (!shown) return;
		try {
			localStorage.setItem(SEEN_KEY, "1");
		} catch {
			// 保存できなくても出す
		}
		const d = dialog.current;
		if (d && !d.open) d.showModal();
	}, [shown]);

	if (!shown) return null;
	return (
		<dialog ref={dialog} className="welcome" aria-labelledby="welcome-title" onClose={close} onCancel={close}>
			<div className="welcome-grip sp-only" aria-hidden="true" />
			<button type="button" className="icon-btn welcome-close desk-only" aria-label="閉じる" onClick={close}>
				<X size={16} aria-hidden="true" />
			</button>
			<div className="welcome-head rise">
				<span className="welcome-disc" aria-hidden="true">
					<Disc3 size={34} />
				</span>
				<div>
					<h2 id="welcome-title" className="welcome-title">
						cool へようこそ
					</h2>
					<p className="sub small" style={{ margin: 0 }}>
						ログインなしで、すぐに使えます
					</p>
				</div>
			</div>
			<WelcomeSteps />
			<button type="button" className="btn dark block rise" style={{ animationDelay: "0.28s" }} onClick={close} autoFocus>
				はじめる
			</button>
			<Link to="/settings/notify" className="welcome-app rise" style={{ animationDelay: "0.34s" }} onClick={close}>
				iPhone アプリなら、反応を通知で受け取れます
			</Link>
		</dialog>
	);
};

export default Welcome;
