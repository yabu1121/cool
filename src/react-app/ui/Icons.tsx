type P = { size?: number };

export const Wave = ({ width = 30, color = "#64AFDD" }: { width?: number; color?: string }) => (
	<svg className="wave" width={width} height={width * 0.36} viewBox="0 0 34 12" aria-hidden="true">
		<path d="M1 6c3.5-5 7-5 10.5 0s7 5 10.5 0 7-5 10.5 0" fill="none" stroke={color} strokeWidth="2.8" strokeLinecap="round" />
	</svg>
);

export const Play = ({ size = 14 }: P) => (
	<svg width={size} height={size} viewBox="0 0 16 16" aria-hidden="true">
		<path d="M4 2.5v11l9-5.5z" fill="currentColor" />
	</svg>
);

export const Search = ({ size = 18 }: P) => (
	<svg width={size} height={size} viewBox="0 0 18 18" aria-hidden="true">
		<circle cx="8" cy="8" r="5.5" fill="none" stroke="currentColor" strokeWidth="1.6" />
		<path d="M12.2 12.2L16 16" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
	</svg>
);

export const Back = ({ size = 18 }: P) => (
	<svg width={size} height={size} viewBox="0 0 20 20" aria-hidden="true">
		<path d="M12.5 4l-6 6 6 6" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
	</svg>
);

export const Close = ({ size = 16 }: P) => (
	<svg width={size} height={size} viewBox="0 0 16 16" aria-hidden="true">
		<path d="M3 3l10 10M13 3L3 13" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
	</svg>
);

export const More = ({ size = 20 }: P) => (
	<svg width={size} height={size} viewBox="0 0 20 20" aria-hidden="true">
		<circle cx="4" cy="10" r="1.6" fill="currentColor" />
		<circle cx="10" cy="10" r="1.6" fill="currentColor" />
		<circle cx="16" cy="10" r="1.6" fill="currentColor" />
	</svg>
);

export const Chevron = ({ size = 16, up = false }: P & { up?: boolean }) => (
	<svg width={size} height={size} viewBox="0 0 16 16" aria-hidden="true">
		<path
			d={up ? "M3.5 10l4.5-4.5L12.5 10" : "M3.5 6l4.5 4.5L12.5 6"}
			fill="none"
			stroke="currentColor"
			strokeWidth="2"
			strokeLinecap="round"
			strokeLinejoin="round"
		/>
	</svg>
);

export const NavIcon = ({ d, size = 22 }: P & { d: string }) => (
	<svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
		<path d={d} fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" />
	</svg>
);

export const Pause = ({ size = 16 }: P) => (
	<svg width={size} height={size} viewBox="0 0 16 16" aria-hidden="true">
		<path d="M4.5 3v10M11.5 3v10" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" />
	</svg>
);
