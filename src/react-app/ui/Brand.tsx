// ロゴは商標なので Lucide にはない。simple-icons の公式の形を渡す
const Brand = ({ path, size = 22 }: { path: string; size?: number }) => (
	<svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
		<path fill="currentColor" d={path} />
	</svg>
);

export default Brand;
