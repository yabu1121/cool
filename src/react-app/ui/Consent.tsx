import { Link } from "react-router";

const Consent = ({ action, privacyOnly = false, left = false }: { action: string; privacyOnly?: boolean; left?: boolean }) => (
	<p className="consent" style={left ? { textAlign: "left" } : undefined}>
		{action}と、
		{!privacyOnly && (
			<>
				<Link to="/terms">利用規約</Link>と
			</>
		)}
		<Link to="/privacy">プライバシーポリシー</Link>に同意したことになります
	</p>
);

export default Consent;
