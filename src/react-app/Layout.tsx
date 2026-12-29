import { useEffect, useLayoutEffect, useRef } from "react";
import { Outlet, useLocation, useNavigationType } from "react-router";
import { api, deviceId } from "./api";
import { authClient } from "./auth";
import { fetchCached, forget } from "./cache";
import { clearMarks, loadMe } from "./reactions";
import { followReply } from "./reply";
import { myReactions } from "./ui/store";
import { BottomNav, SideRail } from "./ui/Nav";
import Sky from "./ui/Sky";

const CLAIMED = "cool:claimed:";
const forgetClaims = () => {
	try {
		for (const k of Object.keys(localStorage)) if (k.startsWith(CLAIMED)) localStorage.removeItem(k);
	} catch {
		// 保存できないブラウザには、印もない
	}
};

const Layout = () => {
	const { pathname, search } = useLocation();
	useLayoutEffect(() => followReply(pathname, search), [pathname, search]);
	// 別のページへ進んだら上から見せる（戻ったときの位置は、ブラウザが戻す）
	const action = useNavigationType();
	const lastPath = useRef(pathname);
	useLayoutEffect(() => {
		if (lastPath.current === pathname) return;
		lastPath.current = pathname;
		if (action === "PUSH") window.scrollTo(0, 0);
	}, [pathname, action]);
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
		// ログアウト中に付けた分も、次にログインしたときに移す
		if (!userId) forgetClaims();
		const sync = () => {
			if (userId || myReactions.get().length > 0) fetchCached("me", loadMe).catch(() => undefined);
		};
		const claim = async () => {
			const flag = `${CLAIMED}${userId}`;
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
		</div>
	);
};

export default Layout;
