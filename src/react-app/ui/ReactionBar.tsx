import { useEffect, useRef, useState } from "react";
import { REACTIONS, type Reaction, type ReactionCounts } from "../api";
import { markReaction, readCounts, sendReaction } from "../reactions";
import { REACTION_ICONS } from "./reactionIcons";
import { myReactions } from "./store";

const ZERO: ReactionCounts = { cool: 0, shimiru: 0, agaru: 0, toriha: 0 };

const marksOf = (list: string[], momentId: number) =>
	REACTIONS.filter((r) => list.includes(`${momentId}:${r.id}`))
		.map((r) => r.id)
		.join();

type Props = { momentId: number; counts?: ReactionCounts; variant?: "tiles" | "pills" | "cards" };

const ReactionBar = ({ momentId, counts, variant = "tiles" }: Props) => {
	const mine = myReactions.use();
	const [local, setLocal] = useState<{ id: number; counts: ReactionCounts } | null>(null);
	const shown = local?.id === momentId ? local.counts : (counts ?? ZERO);

	// ここで押していないのに印が変わったら（別の端末やほかの画面で押した分）、数も読み直す
	const marked = marksOf(mine, momentId);
	const settled = useRef({ id: momentId, marked });
	const taps = useRef(0);
	const lastTap = useRef<Partial<Record<Reaction, number>>>({});
	useEffect(() => {
		const before = settled.current;
		settled.current = { id: momentId, marked };
		if (before.id !== momentId || before.marked === marked) return;
		const tap = taps.current;
		readCounts(momentId)
			.then((now) => {
				if (now && tap === taps.current && settled.current.id === momentId) setLocal({ id: momentId, counts: now });
			})
			.catch(() => undefined);
	}, [momentId, marked]);

	const mark = (key: string, on: boolean) => {
		markReaction(key, on);
		settled.current = {
			id: momentId,
			marked: marksOf(myReactions.get(), momentId),
		};
	};

	const toggle = async (kind: Reaction) => {
		const key = `${momentId}:${kind}`;
		const on = !mine.includes(key);
		taps.current += 1;
		const tap = taps.current;
		lastTap.current[kind] = tap;
		// 続けて別の種類を押すと、返事の届く順が入れ替わることがある。その種類の数だけを直し、ほかの種類は触らない
		const setCount = (next: (n: number) => number) =>
			setLocal((l) => {
				const now = l?.id === momentId ? l.counts : shown;
				return { id: momentId, counts: { ...now, [kind]: Math.max(0, next(now[kind])) } };
			});
		mark(key, on);
		setCount((n) => n + (on ? 1 : -1));
		try {
			const r = await sendReaction(momentId, kind, on);
			if (lastTap.current[kind] === tap && settled.current.id === momentId) setCount(() => r.reactions[kind]);
		} catch {
			mark(key, !on);
			if (settled.current.id === momentId) setCount((n) => n + (on ? -1 : 1));
		}
	};

	return (
		<div role="group" aria-label="リアクション" className={variant === "tiles" ? "rx-tiles" : variant === "cards" ? "rx-cards" : "rx-pills"}>
			{REACTIONS.map((r) => {
				const on = mine.includes(`${momentId}:${r.id}`);
				const { icon: I, fill } = REACTION_ICONS[r.id];
				const icon = <I className="rx-icon" size={20} strokeWidth={1.9} fill={on && fill ? r.fg : "none"} color={on ? r.fg : "#2A323D"} aria-hidden="true" />;
				return (
					<button
						key={r.id}
						type="button"
						aria-pressed={on}
						aria-label={`${r.label} ${shown[r.id]}`}
						className={`${variant === "tiles" ? "rx-tile" : variant === "cards" ? "rx-card" : "rx-pill"} ${on ? `rx-on ${r.id}` : ""}`}
						style={{ background: on ? r.bg : undefined }}
						onClick={() => toggle(r.id)}
					>
						{variant === "tiles" ? (
							<>
								<span className="row" style={{ gap: 4 }}>
									{icon}
									<span className="rx-count">{shown[r.id]}</span>
								</span>
								<span className="rx-label">{r.label}</span>
							</>
						) : variant === "cards" ? (
							// フィードの札：アイコン・名前・数を横に並べる（2×2）
							<>
								{icon}
								<span className="rx-name">{r.label}</span>
								<span className="rx-count">{shown[r.id]}</span>
							</>
						) : (
							<>
								{icon}
								<span>{r.label}</span>
								<span className="rx-count">{shown[r.id]}</span>
							</>
						)}
					</button>
				);
			})}
		</div>
	);
};

export default ReactionBar;
