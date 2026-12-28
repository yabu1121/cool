import { api, type Me, type Reaction } from "./api";
import { myReactions } from "./ui/store";

// 自分が押したリアクションの印（"切り抜きのid:種類"）を、サーバーの記録にそろえる。
// 正しいのはサーバーの記録で、手元の印は押した状態をすぐ出すための写し

// /api/me が一度に返すリアクションの数の上限（サーバーの limit と同じ）
const REACTED_MAX = 600;

// 印を変えるたびに増やす。読んでいる間に変わったら、その古い返事では上書きしない
let revision = 0;
// サーバーに送っている途中の数
let sending = 0;

export const markReaction = (key: string, on: boolean) => {
	revision += 1;
	if (on) myReactions.add(key);
	else myReactions.remove(key);
};

export const clearMarks = () => {
	revision += 1;
	myReactions.clear();
};

export const sendReaction = async (momentId: number, kind: Reaction, on: boolean) => {
	sending += 1;
	try {
		return await api.react(momentId, kind, on);
	} finally {
		sending -= 1;
		revision += 1;
	}
};

const matchMarks = (me: Me) => {
	const server = me.reacted.flatMap((m) => (m.kinds ?? []).map((k) => `${m.id}:${k}`));
	// 多くて全部は届いていないときは、足すだけにする
	myReactions.replace(server.length < REACTED_MAX ? server : [...new Set([...myReactions.get(), ...server])]);
};

// 自分の情報を読み、手元の印もそろえる。別の端末で付けた分は足し、サーバーにない分は外す
export const loadMe = async () => {
	const since = revision;
	const me = await api.me();
	if (sending === 0 && revision === since) matchMarks(me);
	return me;
};

// 1つの切り抜きの、いまのリアクションの数。送っている途中なら、終わってから読む
export const readCounts = async (momentId: number) => {
	for (let i = 0; sending > 0 && i < 50; i += 1) await new Promise((r) => setTimeout(r, 100));
	return (await api.moment(String(momentId))).moment.reactions;
};
