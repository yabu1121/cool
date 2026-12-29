import { Link } from "react-router";

// 曲を読めなかったとき。スマホの曲のページは下のメニューがないので、ここから動けるようにする
const LoadFailed = ({ message, onRetry }: { message: string; onRetry: () => void }) => (
	<div className="wrap stack">
		<p className="error" role="alert">
			{message}
		</p>
		<div className="row" style={{ gap: 8 }}>
			<button type="button" className="btn dark small" onClick={onRetry}>
				もう一度
			</button>
			<Link to="/songs" className="btn pale small">
				曲を探す
			</Link>
		</div>
	</div>
);

export default LoadFailed;
