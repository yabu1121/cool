import logo from "../../../brand/morceau-logo-small.svg";
import logoOnSky from "../../../brand/morceau-logo-small-on-sky.svg";

// 511:88 は、書き出したロゴ（brand/make-logo.mjs）の縦横の比
const RATIO = 88 / 511;

const Logo = ({ width = 92, onSky = false }: { width?: number; onSky?: boolean }) => (
	<img className="logo" src={onSky ? logoOnSky : logo} width={width} height={Math.round(width * RATIO)} alt="morceau" />
);

export default Logo;
