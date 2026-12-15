import { useEffect, useRef } from "react";
import { Outlet, useLocation } from "react-router";
import { api, deviceId } from "./api";
import { authClient } from "./auth";
import { fetchCached, forget } from "./cache";
import { myReactions } from "./ui/store";
import { BottomNav, SideRail } from "./ui/Nav";
import Sky from "./ui/Sky";
import Welcome from "./ui/Welcome";

const Layout = () => {
	const { pathname } = useLocation();
	const full = pathname === "/" || pathname.startsWith("/c/");
	// 曲のページは、スマホでは下のメニューを出さず、切り抜く操作のパネルを画面の下に置く
	const song = pathname.startsWith("/songs/");
	const { data: session } = authClient.useSession();
	const userId = session?.user.id;

	// ログインした・ログアウトしたら、前の人のコレクションや「自分の切り抜き」を手元に残さない
	const lastUser = useRef(userId);
	useEffect(() => {
		if (lastUser.current === userId) return;
		lastUser.current = userId;
		forget("me", "song:", "notices:");
	}, [userId]);

	useEffect(() => {
		if (!userId) return;
		const flag = `cool:claimed:${userId}`;
		const run = async () => {
			if (localStorage.getItem(flag) !== deviceId()) {
				await api.claim();
				localStorage.setItem(flag, deviceId());
			}
			const me = await fetchCached("me", api.me);
			for (const m of me.reacted) for (const k of m.kinds ?? []) myReactions.add(`${m.id}:${k}`);
		};
		run().catch(() => undefined);
	}, [userId]);
	return (
		<div className="app">
			<Sky />
			<SideRail />
			<main className={`main ${full ? "full" : ""} ${song ? "song" : ""}`}>
				<Outlet />
			</main>
			{pathname !== "/post" && !song && <BottomNav />}
			{/* フィードでは、案内の代わりに「フィードの見かた」を出す（FeedPage） */}
			{!pathname.startsWith("/admin") && !full && <Welcome />}
		</div>
	);
};

export default Layout;
