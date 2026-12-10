import { useEffect, useState } from "react";
import { Link } from "react-router";
import { api } from "../api";
import { authClient } from "../auth";

let googleCache: boolean | null = null;

const AccountButton = ({ label = "ログイン" }: { label?: string }) => {
	const { data: session, isPending } = authClient.useSession();
	const [google, setGoogle] = useState<boolean | null>(googleCache);

	useEffect(() => {
		if (googleCache !== null) return;
		api
			.authConfig()
			.then((r) => {
				googleCache = r.google;
				setGoogle(r.google);
			})
			.catch(() => setGoogle(false));
	}, []);

	if (isPending) return null;

	if (session?.user) {
		return (
			<Link to="/settings" className="account-btn" aria-label={`${session.user.name}（アカウント）`}>
				{session.user.image ? (
					<img src={session.user.image} alt="" width={36} height={36} />
				) : (
					<span className="num">{session.user.name.slice(0, 1)}</span>
				)}
			</Link>
		);
	}

	if (!google) return null;

	return (
		<button
			type="button"
			className="btn white small login-btn"
			onClick={() => authClient.signIn.social({ provider: "google", callbackURL: location.pathname })}
		>
			{label}
		</button>
	);
};

export default AccountButton;
