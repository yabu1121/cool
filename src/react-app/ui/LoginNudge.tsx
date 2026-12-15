import { authClient } from "../auth";
import AccountButton from "./AccountButton";

const LoginNudge = () => {
	const { data: session, isPending } = authClient.useSession();
	if (isPending || session?.user) return null;
	return (
		<div className="login-nudge">
			<span className="small sub">ログインすると、別の端末でも自分の切り抜きが見られます</span>
			<AccountButton label="ログイン" />
		</div>
	);
};

export default LoginNudge;
