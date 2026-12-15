import { Pointer, Radio, Scissors } from "lucide-react";
import { useMemo, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router";
import { api, type Me } from "../api";
import { useCached } from "../cache";
import LoginButtons from "../ui/LoginButtons";
import SettingsButton from "../ui/SettingsButton";
import { useWide } from "../ui/useWide";
import Crate from "./collection/Crate";
import Deck from "./collection/Deck";
import { useReduced } from "./collection/motion";
import { monthSummary, toRecords, type Tab } from "./collection/records";

const Empty = ({ tab }: { tab: Tab }) => (
	<div className="col-empty">
		<div className="col-empty-boxes" aria-hidden="true">
			<span />
			<span />
			<span />
		</div>
		{tab === "reacted" ? (
			<>
				<p className="col-empty-title">まだ棚は空っぽです</p>
				<p className="sub col-empty-text">フィードで札を押すと、その曲のレコードが届きます</p>
				<Link to="/" className="btn yellow col-empty-btn">
					<Radio size={18} aria-hidden="true" />
					フィードへ
				</Link>
			</>
		) : (
			<>
				<p className="col-empty-title">まだ切り抜いた曲はありません</p>
				<p className="sub col-empty-text">切り抜くと、その曲のレコードが棚に並びます</p>
				<Link to="/post" className="btn yellow col-empty-btn">
					<Scissors size={18} aria-hidden="true" />
					切り抜く
				</Link>
			</>
		)}
	</div>
);

const LoginCard = () => (
	<section className="col-login" aria-label="ログイン">
		<div>
			<p className="col-login-title">ログインすると、棚を引き継げます</p>
			<p className="sub small">別の端末でも、同じレコードが並びます</p>
		</div>
		<LoginButtons />
	</section>
);

const CollectionPage = () => {
	const [params, setParams] = useSearchParams();
	const tab: Tab = params.get("tab") === "mine" ? "mine" : "reacted";
	const wide = useWide();
	const reduced = useReduced();
	const fetched = useCached<Me>("me", api.me);
	const me = fetched.data ?? null;
	const [now] = useState(() => new Date());

	const recs = useMemo(() => (me ? toRecords(tab === "mine" ? me.mine : me.reacted, tab) : []), [me, tab]);
	const summary = useMemo(() => monthSummary(me?.reacted ?? [], now), [me, now]);
	const [focus, setFocus] = useState(0);
	const focused = recs[Math.min(focus, recs.length - 1)] ?? null;

	// プレーヤーの盤（乗せる動きはまだない）
	const deckDisc = useRef<HTMLSpanElement>(null);

	const setTab = (t: Tab) => {
		const next = new URLSearchParams(params);
		if (t === "mine") next.set("tab", "mine");
		else next.delete("tab");
		setParams(next, { replace: true });
		setFocus(0);
	};

	const tabs = (
		<div className="seg col-tabs" role="tablist" aria-label="棚の中身">
			<button type="button" role="tab" aria-selected={tab === "reacted"} onClick={() => setTab("reacted")}>
				反応した
			</button>
			<button type="button" role="tab" aria-selected={tab === "mine"} onClick={() => setTab("mine")}>
				切り抜いた
			</button>
		</div>
	);
	const caption = focused && (
		<div key={focused.key} className="col-caption" aria-live="polite">
			<div className="col-caption-title ellipsis">{focused.song.title}</div>
			<div className="sub col-caption-sub ellipsis">
				{focused.song.artistName}・反応 <span className="num">{focused.count}</span>
			</div>
			<div className="sub col-caption-hint">
				<Pointer size={15} aria-hidden="true" />
				押してプレーヤーに乗せる
			</div>
		</div>
	);

	const crate = recs.length > 0 && (
		<Crate
			recs={recs}
			wide={wide}
			focus={Math.min(focus, recs.length - 1)}
			onFocus={setFocus}
			onPut={() => undefined}
			hiddenKey={null}
			reduced={reduced}
			keys
		/>
	);
	const empty = me && recs.length === 0;
	const nothingAtAll = me && me.reacted.length === 0 && me.mine.length === 0;

	return (
		<div className="col">
			<div className="col-head">
				<h1 className="page-title">コレクション</h1>
				<span className="sp-only">
					<SettingsButton />
				</span>
			</div>

			{nothingAtAll && !me.user && <LoginCard />}
			{fetched.error && <p className="error">{fetched.error}</p>}
			{!me && !fetched.error && <p className="muted">読み込み中…</p>}

			{me && (
				<>
					<div className="col-top">
						<Deck
							rec={null}
							discRef={deckDisc}
							armDown={false}
							spinning={false}
							hideDisc={false}
							playing={false}
							onToggle={() => undefined}
							summary={summary}
							big={wide}
						/>
						{wide && (
							<div className="col-side">
								{empty ? (
									<>
										{!nothingAtAll && tabs}
										<Empty tab={tab} />
									</>
								) : (
									<>
										{caption}
										{tabs}
									</>
								)}
							</div>
						)}
					</div>

					{wide ? (
						crate
					) : (
						<>
							{!nothingAtAll && (
								<div className="col-bar">
									{tabs}
									{recs.length > 0 && <span className="sub small">{recs.length}枚</span>}
								</div>
							)}
							{empty ? <Empty tab={tab} /> : crate}
							{caption}
						</>
					)}
				</>
			)}
		</div>
	);
};

export default CollectionPage;
