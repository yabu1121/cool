import { Link } from "react-router";
import { authClient } from "../auth";
import { useAuthConfig } from "./authConfig";

const AccountButton = ({ label = "ログイン" }: { label?: string }) => {
	const { data: session, isPending } = authClient.useSession();
	const config = useAuthConfig();

	if (isPending) return null;

	if (session?.user) {
		return (
			<Link to="/settings/account" className="account-btn" aria-label={`${session.user.name}（アカウント）`}>
				{session.user.image ? <img src={session.user.image} alt="" width={36} height={36} /> : <span className="num">{session.user.name.slice(0, 1)}</span>}
			</Link>
		);
	}

	if (!config?.google && !config?.apple) return null;

	return (
		<Link to="/settings/account" className="btn white small login-btn">
			{label}
		</Link>
	);
};

export default AccountButton;
