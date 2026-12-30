// 前のドメインの値を、ほかのファイルが読む前に入れる（順番を変えない）
import { leaving } from "./move";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { createBrowserRouter, redirect, RouterProvider } from "react-router";
import "./index.css";
import Layout from "./Layout";
import CollectionPage from "./pages/CollectionPage";
import ExplorePage from "./pages/ExplorePage";
import FeedPage from "./pages/FeedPage";
import NotFoundPage from "./pages/NotFoundPage";
import PostPage from "./pages/PostPage";
import PrivacyPage from "./pages/PrivacyPage";
import RankingPage from "./pages/RankingPage";
import DeleteAccountPage from "./pages/DeleteAccountPage";
import SettingsPage from "./pages/SettingsPage";
import AccountPane from "./pages/settings/AccountPane";
import NoticesPane from "./pages/settings/NoticesPane";
import { ContactPane, HelpPane, HiddenPane, LicensesPane, NotifyPane, PlayPane, ReleasesPane } from "./pages/settings/panes";
import SongListenPage from "./pages/SongListenPage";
import SongPage from "./pages/SongPage";
import TermsPage from "./pages/TermsPage";
import { entryOf, sourceOf, stopTracking, track } from "./track";

const router = createBrowserRouter([
	{
		element: <Layout />,
		children: [
			{ path: "/", element: <FeedPage /> },
			{ path: "/post", element: <PostPage /> },
			{ path: "/songs", element: <ExplorePage /> },
			{ path: "/songs/:id", element: <SongListenPage /> },
			{ path: "/songs/:id/cut", element: <SongPage /> },
			{ path: "/c/:id", element: <FeedPage /> },
			{ path: "/ranking", element: <RankingPage /> },
			{ path: "/ranking/:kind", loader: ({ params }) => redirect(`/ranking?kind=${encodeURIComponent(params.kind ?? "")}`) },
			{ path: "/me", element: <CollectionPage /> },
			{
				path: "/settings",
				element: <SettingsPage />,
				children: [
					// PC では一覧の右にアカウントを出す（スマホは一覧だけ）
					{ index: true, element: <AccountPane /> },
					{ path: "account", element: <AccountPane /> },
					{ path: "notices", element: <NoticesPane /> },
					{ path: "notify", element: <NotifyPane /> },
					{ path: "play", element: <PlayPane /> },
					{ path: "hidden", element: <HiddenPane /> },
					{ path: "help", element: <HelpPane /> },
					{ path: "contact", element: <ContactPane /> },
					{ path: "releases", element: <ReleasesPane /> },
					{ path: "licenses", element: <LicensesPane /> },
				],
			},
			{ path: "/settings/delete", element: <DeleteAccountPage /> },
			{ path: "/contact", loader: () => redirect("/settings/contact") },
			{ path: "/terms", element: <TermsPage /> },
			{ path: "/privacy", element: <PrivacyPage /> },
			{ path: "*", element: <NotFoundPage /> },
		],
	},
]);

const start = () => {
	// 自分の端末を数えないようにするときは、一度 ?notrack を付けて開く（付けた印は URL から消す）
	const params = new URLSearchParams(location.search);
	if (params.has("notrack")) {
		stopTracking();
		params.delete("notrack");
		const rest = params.toString();
		history.replaceState(history.state, "", `${location.pathname}${rest ? `?${rest}` : ""}${location.hash}`);
	}
	track("visit", { detail: entryOf(location.pathname) });
	const source = sourceOf(document.referrer, navigator.userAgent, location.hostname);
	if (source) track("source", { detail: source });

	createRoot(document.getElementById("root")!).render(
		<StrictMode>
			<RouterProvider router={router} />
		</StrictMode>,
	);
};

if (!leaving) start();
