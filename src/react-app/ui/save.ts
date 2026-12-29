// localStorage に書く。止められている・いっぱいのブラウザでは残せないが、開いている間は効くように、落とさずに続ける
export const save = (key: string, value: string) => {
	try {
		localStorage.setItem(key, value);
	} catch {
		// 残せないだけ
	}
};
