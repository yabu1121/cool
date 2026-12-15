import {
	ChartColumn,
	Check as LCheck,
	ChevronDown,
	ChevronLeft,
	ChevronUp,
	Ellipsis,
	LayoutGrid,
	Pause as LPause,
	Play as LPlay,
	Radio,
	Search as LSearch,
	Share as LShare,
	Volume2,
	VolumeX,
	X,
	type LucideIcon,
} from "lucide-react";

// アイコンは Lucide を使う（手で描かない）。名前は前のまま残し、呼ぶ側は変えずに済むようにしている
type P = { size?: number };

// 波の線は cool のロゴの一部（アイコンではない）なので、ここだけ描いている
export const Wave = ({ width = 30, color = "#64AFDD" }: { width?: number; color?: string }) => (
	<svg className="wave" width={width} height={width * 0.36} viewBox="0 0 34 12" aria-hidden="true">
		<path d="M1 6c3.5-5 7-5 10.5 0s7 5 10.5 0 7-5 10.5 0" fill="none" stroke={color} strokeWidth="2.8" strokeLinecap="round" />
	</svg>
);

export const Play = ({ size = 14 }: P) => <LPlay size={size} fill="currentColor" aria-hidden="true" />;
export const Pause = ({ size = 16 }: P) => <LPause size={size} fill="currentColor" aria-hidden="true" />;
export const Search = ({ size = 18 }: P) => <LSearch size={size} aria-hidden="true" />;
export const Back = ({ size = 18 }: P) => <ChevronLeft size={size} strokeWidth={2.4} aria-hidden="true" />;
export const Close = ({ size = 16 }: P) => <X size={size} strokeWidth={2.4} aria-hidden="true" />;
export const Check = ({ size = 16 }: P) => <LCheck size={size} strokeWidth={2.6} aria-hidden="true" />;
export const Share = ({ size = 16 }: P) => <LShare size={size} aria-hidden="true" />;
export const More = ({ size = 20 }: P) => <Ellipsis size={size} strokeWidth={2.4} aria-hidden="true" />;

export const Chevron = ({ size = 16, up = false }: P & { up?: boolean }) =>
	up ? <ChevronUp size={size} strokeWidth={2.4} aria-hidden="true" /> : <ChevronDown size={size} strokeWidth={2.4} aria-hidden="true" />;

export const Speaker = ({ size = 18, off = false }: P & { off?: boolean }) =>
	off ? <VolumeX size={size} aria-hidden="true" /> : <Volume2 size={size} aria-hidden="true" />;

// 下のメニューのアイコン。d には navIcons.ts の名前が入る
const NAV: Record<string, LucideIcon> = { feed: Radio, songs: LSearch, rank: ChartColumn, me: LayoutGrid };
export const NavIcon = ({ d, size = 22 }: P & { d: string }) => {
	const I = NAV[d] ?? Radio;
	return <I size={size} strokeWidth={1.9} aria-hidden="true" />;
};
