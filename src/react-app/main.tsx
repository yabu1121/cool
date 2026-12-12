import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { createBrowserRouter, redirect, RouterProvider } from "react-router";
import "./index.css";
import Layout from "./Layout";
import AdminPage from "./pages/AdminPage";
import CollectionPage from "./pages/CollectionPage";
import ExplorePage from "./pages/ExplorePage";
import FeedPage from "./pages/FeedPage";
import NotFoundPage from "./pages/NotFoundPage";
import PostPage from "./pages/PostPage";
import PrivacyPage from "./pages/PrivacyPage";
import RankingPage from "./pages/RankingPage";
import DeleteAccountPage from "./pages/DeleteAccountPage";
import SettingsPage from "./pages/SettingsPage";
import SharedPage from "./pages/SharedPage";
import SongPage from "./pages/SongPage";
import TermsPage from "./pages/TermsPage";
import { entryOf, track } from "./track";

const router = createBrowserRouter([
	{
		element: <Layout />,
		children: [
			{ path: "/", element: <FeedPage /> },
			{ path: "/post", element: <PostPage /> },
			{ path: "/songs", element: <ExplorePage /> },
			{ path: "/songs/:id", element: <SongPage /> },
			{ path: "/c/:id", element: <SharedPage /> },
			{ path: "/ranking", element: <RankingPage /> },
			{ path: "/ranking/:kind", loader: ({ params }) => redirect(`/ranking?kind=${encodeURIComponent(params.kind ?? "")}`) },
			{ path: "/me", element: <CollectionPage /> },
			{ path: "/settings", element: <SettingsPage /> },
			{ path: "/settings/delete", element: <DeleteAccountPage /> },
			{ path: "/contact", loader: () => redirect("/settings") },
			{ path: "/terms", element: <TermsPage /> },
			{ path: "/privacy", element: <PrivacyPage /> },
			{ path: "/admin", element: <AdminPage /> },
			{ path: "*", element: <NotFoundPage /> },
		],
	},
]);

if (!location.pathname.startsWith("/admin")) track("visit", { detail: entryOf(location.pathname) });

createRoot(document.getElementById("root")!).render(
	<StrictMode>
		<RouterProvider router={router} />
	</StrictMode>,
);
