import { useEffect, useLayoutEffect, useRef } from "react";
import { Outlet, useLocation } from "react-router";
import { api, deviceId } from "./api";
import { authClient } from "./auth";
import { fetchCached, forget } from "./cache";
import { clearMarks, loadMe } from "./reactions";
import { followReply } from "./reply";
import { myReactions } from "./ui/store";
import { BottomNav, SideRail } from "./ui/Nav";
import Sky from "./ui/Sky";
import Welcome from "./ui/Welcome";

const Layout = () => {
	const { pathname, search } = useLocation();
	useLayoutEffect(() => followReply(pathname, search), [pathname, search]);
	const full = pathname === "/" || pathname.startsWith("/c/");
	// 曲のページは、スマホでは下のメニューを出さず、切り抜く操作のパネルを画面の下に置く
	const song = pathname.startsWith("/songs/");
	const { data: session, isPending, error } = authClient.useSession();
	const userId = session?.user.id;

	// ログインした・ログアウトしたら、前の人のコレクションや「自分の切り抜き」を手元に残さない
	const lastUser = useRef(userId);
	useEffect(() => {
		if (lastUser.current === userId) return;
		// 開いた直後にログインの状態が分かっただけのときは、置いてある印をそのまま使う
		if (lastUser.current) clearMarks();
		lastUser.current = userId;
		forget("me", "song:", "notices:");
	}, [userId]);

	// ログインしたら、この端末で付けた分をアカウントに移してから、リアクションの印をサーバーの記録にそろえる。
	// ログインしていないときも、前の人の印が残っていることがあるので、印があればそろえる
	const known = !isPending && !error;
	useEffect(() => {
		if (!known) return;
		const sync = () => {
			if (userId || myReactions.get().length > 0) fetchCached("me", loadMe).catch(() => undefined);
		};
		const claim = async () => {
			const flag = `cool:claimed:${userId}`;
			if (!userId || localStorage.getItem(flag) === deviceId()) return;
			await api.claim();
			localStorage.setItem(flag, deviceId());
		};
		claim()
			.catch(() => undefined)
			.then(sync);
		// 別の端末で付けた・外した分を、このタブに戻ったときに出す
		const onVisible = () => {
			if (!document.hidden) sync();
		};
		document.addEventListener("visibilitychange", onVisible);
		return () => document.removeEventListener("visibilitychange", onVisible);
	}, [userId, known]);
	return (
		<div className="app">
			<Sky />
			<SideRail />
			<main className={`main ${full ? "full" : ""} ${song ? "song" : ""}`}>
				<Outlet />
			</main>
			{pathname !== "/post" && !song && <BottomNav />}
			{/* フィードでは、案内の代わりに「フィードの見かた」を出す（FeedPage） */}
			{!full && <Welcome />}
		</div>
	);
};

export default Layout;
