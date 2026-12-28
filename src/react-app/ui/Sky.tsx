export const CLOUD = "M28 48c4-17 31-21 41-7 8-14 35-10 36 7 14 0 22 10 22 19H10c0-10 6-19 18-19z";

const Sky = () => (
	<div className="sky" aria-hidden="true">
		<svg className="cloud" width="230" height="84" viewBox="0 0 140 72" style={{ top: 70, left: "58%", opacity: 0.85 }}>
			<path d={CLOUD} fill="#FFFFFF" />
		</svg>
		<svg className="cloud b" width="160" height="60" viewBox="0 0 140 72" style={{ top: 160, left: "6%", opacity: 0.6 }}>
			<path d={CLOUD} fill="#FFFFFF" />
		</svg>
	</div>
);

export default Sky;
