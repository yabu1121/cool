import { useEffect } from "react";
import { Outlet, useLocation } from "react-router";
import { api, deviceId } from "./api";
import { authClient } from "./auth";
import { myReactions } from "./ui/store";
import { BottomNav, SideRail } from "./ui/Nav";
import Sky from "./ui/Sky";

const Layout = () => {
	const { pathname } = useLocation();
	const full = pathname === "/" || pathname.startsWith("/c/");
	const { data: session } = authClient.useSession();
	const userId = session?.user.id;

	useEffect(() => {
		if (!userId) return;
		const flag = `cool:claimed:${userId}`;
		const run = async () => {
			if (localStorage.getItem(flag) !== deviceId()) {
				await api.claim();
				localStorage.setItem(flag, deviceId());
			}
			const me = await api.me();
			for (const m of me.reacted) for (const k of m.kinds ?? []) myReactions.add(`${m.id}:${k}`);
		};
		run().catch(() => undefined);
	}, [userId]);
	return (
		<div className="app">
			<Sky />
			<SideRail />
			<main className={`main ${full ? "full" : ""}`}>
				<Outlet />
			</main>
			{pathname !== "/post" && <BottomNav />}
		</div>
	);
};

export default Layout;
