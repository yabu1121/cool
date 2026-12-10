import { Link } from "react-router";
import EmptyArt from "../ui/EmptyArt";

const NotFoundPage = () => (
	<div className="wrap">
		<section className="card stack boom" style={{ maxWidth: 520, margin: "40px auto", alignItems: "flex-start" }}>
			<EmptyArt size={110} lost />
			<h1 className="page-title">ページが見つかりません</h1>
			<p className="muted" style={{ margin: 0 }}>
				URL が違うか、削除されたページです。
			</p>
			<Link to="/" className="btn dark">
				フィードへ
			</Link>
		</section>
	</div>
);

export default NotFoundPage;
