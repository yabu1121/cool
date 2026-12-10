type Props = { size?: number; waveColor?: string };

const Disc = ({ px, arc }: { px: number; arc: boolean }) => (
	<svg className="logo-o" width={px} height={px} viewBox="0 0 100 100" aria-hidden="true">
		<circle cx="50" cy="50" r="44" fill="none" stroke={arc ? "#E0EFF8" : "#2A323D"} strokeWidth="12" />
		{arc && <path d="M50 6a44 44 0 0 1 40 26" fill="none" stroke="#FFD84D" strokeWidth="14" strokeLinecap="round" />}
		<g className={arc ? "logo-disc" : undefined}>
			<circle cx="50" cy="50" r="28" fill="#2A323D" />
			<path d="M50 28a22 22 0 0 1 19 11" fill="none" stroke="#FFFFFF" strokeOpacity="0.45" strokeWidth="5" strokeLinecap="round" />
		</g>
		<circle cx="50" cy="50" r="6" fill="#F7F8F9" />
	</svg>
);

const Logo = ({ size = 24, waveColor = "#64AFDD" }: Props) => {
	const o = Math.round(size * 0.62);
	return (
		<span className="logo" aria-label="cool" role="img">
			<svg width={size * 2.1} height={size * 0.46} viewBox="0 0 54 12" aria-hidden="true">
				<path d="M2 8c5-6 9-6 14 0s9 6 14 0 9-6 14 0 7 4 8 2" fill="none" stroke={waveColor} strokeWidth="3" strokeLinecap="round" />
			</svg>
			<span className="logo-word" style={{ fontSize: size }} aria-hidden="true">
				c
				<Disc px={o} arc={false} />
				<Disc px={o} arc />l
			</span>
		</span>
	);
};

export default Logo;
