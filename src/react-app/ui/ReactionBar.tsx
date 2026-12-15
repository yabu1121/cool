import { useState } from "react";
import { api, REACTIONS, type Reaction, type ReactionCounts } from "../api";
import { REACTION_ICONS } from "./reactionIcons";
import { myReactions } from "./store";

const ZERO: ReactionCounts = { cool: 0, shimiru: 0, agaru: 0, toriha: 0 };

type Props = { momentId: number; counts?: ReactionCounts; variant?: "tiles" | "pills" | "cards"; disabled?: boolean };

const ReactionBar = ({ momentId, counts, variant = "tiles", disabled = false }: Props) => {
	const mine = myReactions.use();
	const [local, setLocal] = useState<{ id: number; counts: ReactionCounts } | null>(null);
	const [bump, setBump] = useState<Record<string, number>>({});
	const shown = local?.id === momentId ? local.counts : (counts ?? ZERO);

	const toggle = async (kind: Reaction) => {
		const key = `${momentId}:${kind}`;
		const on = !mine.includes(key);
		if (on) myReactions.add(key);
		else myReactions.remove(key);
		setBump((b) => ({ ...b, [kind]: (b[kind] ?? 0) + 1 }));
		setLocal({ id: momentId, counts: { ...shown, [kind]: Math.max(0, shown[kind] + (on ? 1 : -1)) } });
		try {
			const r = await api.react(momentId, kind, on);
			setLocal({ id: momentId, counts: r.reactions });
		} catch {
			if (on) myReactions.remove(key);
			else myReactions.add(key);
			setLocal({ id: momentId, counts: shown });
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
						key={`${r.id}-${on ? (bump[r.id] ?? 0) : "off"}`}
						type="button"
						aria-pressed={on}
						aria-label={`${r.label} ${shown[r.id]}`}
						disabled={disabled}
						title={disabled ? "自分の切り抜きです" : undefined}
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
