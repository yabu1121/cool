import { Ellipsis, Plus, Trash2 } from "lucide-react";
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { songLength, type Shelf } from "../../api";
import LoginButtons from "../../ui/LoginButtons";
import { bigArt, type Rec } from "./records";
import Vinyl from "./Vinyl";

type Props = {
	recs: Rec[];
	wide: boolean;
	/** 押した盤と、その盤の要素（プレーヤーへ飛ばす元） */
	onPick: (rec: Rec, disc: HTMLElement) => void;
	/** 自分の棚。null はログインしていない */
	shelves: Shelf[] | null;
	/** 自分の棚の盤（棚の id ごと） */
	shelfRecs: Map<string, Rec[]>;
	onCreate: (name: string) => Promise<unknown>;
	onRename: (id: string, name: string) => Promise<unknown>;
	onDelete: (id: string) => Promise<unknown>;
	error: string | null;
};

const tiltOf = (i: number, salt: number) => `${((i * 7 + salt * 3) % 5) - 2}deg`;

// 木の棚板に並べる。スマホは1段4枚、PC は1段8枚
const Rows = ({ items, per }: { items: ReactNode[]; per: number }) => {
	const all = items;
	const rows: ReactNode[][] = [];
	for (let i = 0; i < all.length; i += per) rows.push(all.slice(i, i + per));
	if (rows.length === 0) rows.push([]);
	return (
		<>
			{rows.map((row, ri) => (
				<div key={ri} className="wall-row">
					<ul className="wall-items">{row}</ul>
					<span className="wall-board" aria-hidden="true" />
				</div>
			))}
		</>
	);
};

const ShelfMenu = ({ shelf, onRename, onDelete }: { shelf: Shelf; onRename: () => void; onDelete: () => void }) => {
	const [open, setOpen] = useState(false);
	const [confirm, setConfirm] = useState(false);
	const box = useRef<HTMLDivElement>(null);
	useEffect(() => {
		if (!open) return;
		const close = (e: PointerEvent) => {
			if (!box.current?.contains(e.target as Node)) {
				setOpen(false);
				setConfirm(false);
			}
		};
		const esc = (e: KeyboardEvent) => {
			if (e.key === "Escape") {
				setOpen(false);
				setConfirm(false);
			}
		};
		document.addEventListener("pointerdown", close);
		document.addEventListener("keydown", esc);
		return () => {
			document.removeEventListener("pointerdown", close);
			document.removeEventListener("keydown", esc);
		};
	}, [open]);
	return (
		<div className="wall-menu" ref={box}>
			<button type="button" className="wall-menu-btn" aria-label={`${shelf.name} のメニュー`} aria-expanded={open} onClick={() => setOpen((o) => !o)}>
				<Ellipsis size={18} aria-hidden="true" />
			</button>
			{open && (
				<div className="wall-pop" role="menu" aria-label={`${shelf.name} のメニュー`}>
					{confirm ? (
						<>
							<p className="wall-pop-note">
								「{shelf.name}」を消しますか？
								<br />
								<span className="sub small">中の盤は、月の棚に残ります</span>
							</p>
							<button type="button" role="menuitem" className="wall-pop-item danger" onClick={onDelete}>
								<Trash2 size={16} aria-hidden="true" />
								消す
							</button>
							<button type="button" role="menuitem" className="wall-pop-item" onClick={() => setConfirm(false)}>
								やめる
							</button>
						</>
					) : (
						<>
							<button
								type="button"
								role="menuitem"
								className="wall-pop-item"
								onClick={() => {
									setOpen(false);
									onRename();
								}}
							>
								名前を変える
							</button>
							<button type="button" role="menuitem" className="wall-pop-item danger" onClick={() => setConfirm(true)}>
								棚を消す
							</button>
						</>
					)}
				</div>
			)}
		</div>
	);
};

const NameForm = ({
	initial,
	label,
	submit,
	onDone,
}: {
	initial: string;
	label: string;
	submit: string;
	onDone: (name: string | null) => Promise<unknown> | void;
}) => {
	const [name, setName] = useState(initial);
	const [busy, setBusy] = useState(false);
	const ok = [...name.trim()].length >= 1 && [...name.trim()].length <= 20;
	return (
		<form
			className="wall-form"
			onSubmit={async (e) => {
				e.preventDefault();
				if (!ok || busy) return;
				setBusy(true);
				await onDone(name.trim());
				setBusy(false);
			}}
		>
			<input
				className="input wall-input"
				aria-label={label}
				placeholder="棚の名前（20文字まで）"
				value={name}
				maxLength={40}
				autoFocus
				onChange={(e) => setName(e.target.value)}
				onKeyDown={(e) => e.key === "Escape" && onDone(null)}
			/>
			<button type="submit" className="btn dark small" disabled={!ok || busy}>
				{submit}
			</button>
			<button type="button" className="btn white small" onClick={() => onDone(null)}>
				やめる
			</button>
		</form>
	);
};

// 棚に並べる：いちばん上に自分の棚（名前を付けて作る）、その下に月ごとの棚。
const Wall = ({ recs, wide, onPick, shelves, shelfRecs, onCreate, onRename, onDelete, error }: Props) => {
	const per = wide ? 8 : 4;
	const [creating, setCreating] = useState(false);
	const [renaming, setRenaming] = useState<string | null>(null);
	const months: { key: string; label: string; recs: Rec[] }[] = [];
	for (const r of recs) {
		const last = months[months.length - 1];
		if (last?.key === r.month) last.recs.push(r);
		else months.push({ key: r.month, label: r.monthLabel, recs: [r] });
	}

	const item = (r: Rec, i: number, salt: number, order: number) => {
		const n = r.tracks.length;
		const style = { "--tilt": tiltOf(i, salt), "--delay": `${Math.min(order, 24) * 45}ms` } as CSSProperties;
		return (
			<li key={r.key} className="wall-item" style={style}>
				<button
					type="button"
					className="wall-rec"
					aria-label={`${r.song.title} ${r.song.artistName} をプレーヤーに乗せる`}
					onClick={(e) => {
						const disc = e.currentTarget.querySelector<HTMLElement>(".wall-disc");
						if (disc) onPick(r, disc);
					}}
				>
					<Vinyl
						className="wall-disc"
						size={wide ? 112 : 72}
						art={bigArt(r.song.artworkUrl)}
						arc={{ start: r.top.seconds, end: r.top.endSeconds, len: songLength(r.song) }}
					/>
					<span className="wall-jacket">
						{r.song.artworkUrl ? <img src={r.song.artworkUrl} alt="" draggable={false} /> : <span className="wall-blank">{r.song.title}</span>}
					</span>
					{r.mine && <span className="num my-cut small">MY CUT</span>}
				</button>
				{/* 数はジャケットの外（下）に。ジャケットの絵には何も重ねない */}
				{n > 1 && <span className={`num wall-n ${n >= 3 ? "hot" : ""}`}>×{n}</span>}
			</li>
		);
	};

	// ばねで立つ順番（上の棚から順に）。棚ごとの始まりの番号
	const shelfStart: number[] = [];
	let n0 = 0;
	for (const sh of shelves ?? []) {
		shelfStart.push(n0);
		n0 += shelfRecs.get(sh.id)?.length ?? 0;
	}
	const monthStart: number[] = [];
	for (const m of months) {
		monthStart.push(n0);
		n0 += m.recs.length;
	}

	return (
		<div className="wall">
			<section className="wall-mine" aria-label="自分の棚">
				<h2 className="wall-title">自分の棚</h2>
				{shelves === null ? (
					<div className="wall-login">
						<p className="wall-login-title">ログインすると、自分の棚を作れます</p>
						<p className="sub small">名前を付けた棚に、好きなレコードを並べられます</p>
						<LoginButtons />
					</div>
				) : (
					<>
						{error && (
							<p className="error" role="alert">
								{error}
							</p>
						)}
						{shelves.map((sh, si) => {
							const list = shelfRecs.get(sh.id) ?? [];
							return (
								<section key={sh.id} className="wall-month wall-shelf" aria-label={sh.name}>
									{renaming === sh.id ? (
										<NameForm
											initial={sh.name}
											label="棚の名前"
											submit="変える"
											onDone={async (name) => {
												if (name !== null && name !== sh.name) await onRename(sh.id, name);
												setRenaming(null);
											}}
										/>
									) : (
										<div className="wall-head-row">
											<h3 className="wall-head">
												<span className="wall-tag">{sh.name}</span>
												<span className="sub wall-count">{list.length}枚</span>
											</h3>
											<ShelfMenu shelf={sh} onRename={() => setRenaming(sh.id)} onDelete={() => onDelete(sh.id)} />
										</div>
									)}
									{list.length === 0 ? (
										<div className="wall-empty-shelf">
											<p className="sub small">{wide ? "ジャケットをここへ引いて置く" : "ジャケットを長押しして、ここへ置く"}</p>
											<span className="wall-board" aria-hidden="true" />
										</div>
									) : (
										<Rows items={list.map((r, i) => item(r, i, si + 7, shelfStart[si] + i))} per={per} />
									)}
								</section>
							);
						})}
						{creating ? (
							<NameForm
								initial=""
								label="新しい棚の名前"
								submit="作る"
								onDone={async (name) => {
									if (name !== null) await onCreate(name);
									setCreating(false);
								}}
							/>
						) : (
							<button type="button" className="btn white wall-add" onClick={() => setCreating(true)}>
								<Plus size={16} aria-hidden="true" />
								棚を作る
							</button>
						)}
					</>
				)}
			</section>

			{months.map((m, mi) => (
				<section key={m.key} className="wall-month" aria-label={`${m.label}月`}>
					<h2 className="wall-head">
						<span>{m.label}月</span>
						<span className="sub wall-count">{m.recs.length}枚</span>
					</h2>
					<Rows items={m.recs.map((r, j) => item(r, j, mi, monthStart[mi] + j))} per={per} />
				</section>
			))}
		</div>
	);
};

export default Wall;
