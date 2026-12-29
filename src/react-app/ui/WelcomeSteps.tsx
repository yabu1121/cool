import { Radio, Scissors } from "lucide-react";

// 設定の「使い方」に出す、2行の説明
const WelcomeSteps = () => (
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
				<span className="sub small">いいところが来たら「今のとこ！」。そこから15秒が選ばれるので、「切り抜く」で投稿されます。</span>
			</span>
		</li>
	</ul>
);

export default WelcomeSteps;
