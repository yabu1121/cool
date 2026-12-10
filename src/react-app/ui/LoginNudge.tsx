import { authClient } from "../auth";
import AccountButton from "./AccountButton";

const LoginNudge = () => {
	const { data: session, isPending } = authClient.useSession();
	if (isPending || session?.user) return null;
	return (
		<div
			className="row"
			style={{ justifyContent: "space-between", flexWrap: "wrap", gap: 8, padding: "10px 14px", borderRadius: 18, background: "var(--paper)" }}
		>
			<span className="small sub">ログインすると、別の端末でも自分の切り抜きが見られます</span>
			<AccountButton label="ログインする" />
		</div>
	);
};

export default LoginNudge;
