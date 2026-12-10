type Props = { size?: number; lost?: boolean };

const EmptyArt = ({ size = 120, lost = false }: Props) => (
	<svg className="empty-art" width={size} height={size * 0.92} viewBox="0 0 120 110" aria-hidden="true">
		<path
			d={lost ? "M20 14c6-7 11-7 17 0M52 14c6-7 11-7 17 0M84 14c6-7 11-7 17 0" : "M20 14c6-7 11-7 17 0s11 7 17 0 11-7 17 0 11 7 17 0 9-5 13-2"}
			fill="none"
			stroke="#BFE3F6"
			strokeWidth="4"
			strokeLinecap="round"
		/>
		<circle cx="60" cy="66" r="40" fill="none" stroke="#E0EFF8" strokeWidth="9" />
		<g className="empty-disc">
			<circle cx="60" cy="66" r="27" fill={lost ? "#C7CDD4" : "#2A323D"} />
			<path d="M60 45a21 21 0 0 1 18 10" fill="none" stroke="#FFFFFF" strokeOpacity="0.45" strokeWidth="4" strokeLinecap="round" />
		</g>
		<circle cx="60" cy="66" r="5" fill="#F7F8F9" />
		{!lost && <path d="M60 26a40 40 0 0 1 35 21" fill="none" stroke="#FFD84D" strokeWidth="9" strokeLinecap="round" opacity="0.55" />}
	</svg>
);

export default EmptyArt;
