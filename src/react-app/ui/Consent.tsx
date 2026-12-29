import { agreements, keysOf, useAgreed, type Scope } from "./agreements";

// 書きかけの切り抜きや問い合わせを失わないよう、別のタブで開く
const Doc = ({ to, children }: { to: string; children: string }) => (
	<a href={to} target="_blank" rel="noopener">
		{children}
	</a>
);

const Consent = ({ scope = "all", left = false }: { scope?: Scope; left?: boolean }) => {
	const agreed = useAgreed(scope);
	const toggle = (on: boolean) => {
		for (const k of keysOf(scope)) {
			if (on) agreements.add(k);
			else agreements.remove(k);
		}
	};
	return (
		<label className="consent" style={left ? { justifyContent: "flex-start" } : undefined}>
			<input type="checkbox" checked={agreed} onChange={(e) => toggle(e.target.checked)} />
			<span>
				{scope === "all" && (
					<>
						<Doc to="/terms">利用規約</Doc>と
					</>
				)}
				<Doc to="/privacy">プライバシーポリシー</Doc>に同意する
			</span>
		</label>
	);
};

export default Consent;
