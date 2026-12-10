import { Link } from "react-router";
import { agreements, keysOf, useAgreed, type Scope } from "./agreements";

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
						<Link to="/terms">利用規約</Link>と
					</>
				)}
				<Link to="/privacy">プライバシーポリシー</Link>に同意する
			</span>
		</label>
	);
};

export default Consent;
