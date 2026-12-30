import { forwardRef, useEffect, useImperativeHandle, useRef } from "react";
import { startsMuted } from "./ui/store";

type YTPlayer = {
	seekTo: (seconds: number, allowSeekAhead: boolean) => void;
	playVideo: () => void;
	pauseVideo: () => void;
	loadVideoById: (opts: { videoId: string; startSeconds?: number }) => void;
	cueVideoById: (opts: { videoId: string; startSeconds?: number }) => void;
	mute: () => void;
	unMute: () => void;
	isMuted: () => boolean;
	setVolume?: (volume: number) => void;
	getCurrentTime: () => number;
	getPlayerState: () => number;
	getIframe?: () => HTMLIFrameElement | null;
	getVideoData?: () => { video_id?: string } | undefined;
	destroy: () => void;
};

type YTNamespace = {
	Player: new (
		el: HTMLElement,
		opts: {
			videoId: string;
			playerVars?: Record<string, number | string>;
			events?: {
				onReady?: () => void;
				onError?: (e: { data: number }) => void;
				onStateChange?: (e: { data: number }) => void;
				onAutoplayBlocked?: () => void;
			};
		},
	) => YTPlayer;
};

declare global {
	interface Window {
		YT?: YTNamespace;
		onYouTubeIframeAPIReady?: () => void;
	}
}

// localStorage に cool:debug-player=1 を入れたときだけ、プレーヤーの動きをコンソールに出す（裏のタブでの不具合を調べるため）
const debug = (...args: unknown[]) => {
	try {
		if (localStorage.getItem("cool:debug-player") !== "1") return;
	} catch {
		return;
	}
	console.log(`[cool-player ${new Date().toISOString().slice(11, 23)} ${document.visibilityState}${document.hasFocus() ? "" : " blur"}]`, ...args);
};

const PAUSED = 2;
const CUED = 5;
const UNSTARTED = -1;
// 読み込みを頼んだ動画にまだ切り替わっていないとき、頼み直すまでの間
const RELOAD_RETRY_MS = 4000;
const ENDED = 0;
const PLAYING = 1;
const BUFFERING = 3;
// 自動再生が止められた合図（onAutoplayBlocked）が届かないブラウザのための保険。
// 読み込みが遅いだけのときも同じ「未開始」に見えるので、短くすると、遅い回線で音を消してしまう
const BLOCKED_FALLBACK_MS = 10_000;
const TICK_MS = 200;

let apiReady: Promise<YTNamespace> | null = null;

const loadApi = () => {
	if (apiReady) return apiReady;
	apiReady = new Promise((resolve, reject) => {
		if (window.YT?.Player) {
			resolve(window.YT);
			return;
		}
		const previous = window.onYouTubeIframeAPIReady;
		window.onYouTubeIframeAPIReady = () => {
			previous?.();
			if (window.YT) resolve(window.YT);
		};
		const script = document.createElement("script");
		script.src = "https://www.youtube.com/iframe_api";
		script.onerror = () => {
			// 失敗を持ち続けると、読み込み直すまでどの曲も流せない。次にプレーヤーを置いたときに読み直す
			script.remove();
			apiReady = null;
			reject(new Error("youtube api"));
		};
		document.head.appendChild(script);
	});
	return apiReady;
};

export type Range = { start: number; end: number };

export type PlayerHandle = {
	playFrom: (seconds: number) => void;
	toggle: () => void;
	pause: () => void;
	load: (videoId: string, start: number) => void;
	currentTime: () => number;
	unmute: () => void;
	/** 待っている動画を、音つきで流す。人が押したときに呼ぶ */
	listen: () => void;
};

type Props = {
	/** 変わっても作り直さず、同じプレーヤーで読み込み直す（iPhone で一度出した音を保つため） */
	videoId: string;
	startAt?: number;
	loop: Range | null;
	onTick: (seconds: number, playing: boolean) => void;
	onMuted: (muted: boolean) => void;
	onUnplayable: () => void;
	/** YouTube の部品そのものを読み込めなかったとき（通信断や、広告を止める設定など） */
	onApiError?: () => void;
	/** 区間の終わり（か動画の終わり）まで流れたとき。渡すと、くり返しの前に呼ぶ */
	onLoopEnd?: () => void;
	volume?: number;
	/** 流し始めずに、人が押すのを待つ */
	waitForTap?: boolean;
	/** 押されるのを待っているか。渡すと、音つきの自動再生を止められたときも、音を消さずに待つ */
	onWaiting?: (waiting: boolean) => void;
};

const YouTubePlayer = forwardRef<PlayerHandle, Props>(
	({ videoId, startAt, loop, onTick, onMuted, onUnplayable, onApiError, onLoopEnd, volume, waitForTap, onWaiting }, ref) => {
		const holder = useRef<HTMLDivElement>(null);
		const player = useRef<YTPlayer | null>(null);
		const ready = useRef(false);
		const startRef = useRef(startAt);
		const videoRef = useRef(videoId);
		const loaded = useRef<string | null>(null);
		const loadedAt = useRef(0);
		// 人が止めたかどうか（止めたものを、表に戻ったときに勝手に流さないため）
		const userPaused = useRef(false);
		const loopRef = useRef(loop);
		const tickRef = useRef(onTick);
		const mutedRef = useRef(onMuted);
		const errorRef = useRef(onUnplayable);
		const apiErrorRef = useRef(onApiError);
		const loopEndRef = useRef(onLoopEnd);
		const volumeRef = useRef(volume);
		const waitForTapRef = useRef(waitForTap);
		const waitingRef = useRef(onWaiting);
		const waiting = useRef(false);
		// 今の動画を人が押して流したか
		const tapped = useRef(false);
		// 準備ができる前に「音を出す」「ここから聴く」が押されたか。準備ができたら音つきで流す
		const soundWanted = useRef(false);

		useEffect(() => {
			startRef.current = startAt;
			videoRef.current = videoId;
			loopRef.current = loop;
			tickRef.current = onTick;
			mutedRef.current = onMuted;
			errorRef.current = onUnplayable;
			apiErrorRef.current = onApiError;
			loopEndRef.current = onLoopEnd;
			waitForTapRef.current = waitForTap;
			waitingRef.current = onWaiting;
		});

		const setWaiting = (on: boolean) => {
			waiting.current = on;
			waitingRef.current?.(on);
		};

		// 自動再生が止められたら、押されるのを待つ。待てない画面と、押しても止められたときは、音を消して流し直す
		const graceTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
		// 流し直すのは動画1本につき1回だけ（省電力モードなど、音なしでも止められるときにくり返さないように）
		const retried = useRef(false);
		const onBlocked = (p: YTPlayer, why: string) => {
			clearTimeout(graceTimer.current);
			// 人が止めたものは、止められたと見なして流し直さない
			if (userPaused.current || retried.current || waiting.current) return;
			retried.current = true;
			if (waitingRef.current && !tapped.current) {
				debug("autoplay blocked, waiting", { why, state: p.getPlayerState() });
				p.pauseVideo();
				setWaiting(true);
				return;
			}
			debug("autoplay blocked, muting", { why, state: p.getPlayerState() });
			p.mute();
			p.playVideo();
			mutedRef.current(true);
		};
		const watchAutoplay = (p: YTPlayer) => {
			clearTimeout(graceTimer.current);
			retried.current = false;
			graceTimer.current = setTimeout(() => {
				const state = p.getPlayerState();
				if (state === PLAYING || state === BUFFERING) return;
				onBlocked(p, "timeout");
			}, BLOCKED_FALLBACK_MS);
		};

		// 今の動画を頭出しして、押されるのを待つ
		const hold = (p: YTPlayer) => {
			clearTimeout(graceTimer.current);
			loaded.current = videoRef.current;
			loadedAt.current = Date.now();
			p.cueVideoById({ videoId: videoRef.current, startSeconds: startRef.current ?? 0 });
			setWaiting(true);
		};

		// プレーヤーは1回だけ作る。動画が変わったら下の effect で読み込み直す
		useEffect(() => {
			let cancelled = false;
			let ticker: ReturnType<typeof setInterval> | undefined;
			const mount = document.createElement("div");
			holder.current?.appendChild(mount);

			// 区間の終わりを見る。タブが裏だとタイマーが間引かれるので、表に戻ったときにもすぐ見る
			const check = (p: YTPlayer) => {
				const t = p.getCurrentTime();
				const state = p.getPlayerState();
				const range = loopRef.current;
				if (waiting.current) {
					if (state !== PLAYING) {
						tickRef.current(startRef.current ?? 0, false);
						return;
					}
					setWaiting(false);
				}
				// 次の動画を頼んでも、読み込まれるまでは前の動画の位置が返る。そこに新しい区間を当てると、
				// 前の動画を巻き戻したり（ループに聞こえる）、さらに次へ進んだりするので、切り替わるまで待つ
				const actual = p.getVideoData?.()?.video_id;
				if (actual && loaded.current && actual !== loaded.current) {
					if (Date.now() - loadedAt.current > RELOAD_RETRY_MS) {
						debug("video not switched, reloading", { actual, want: loaded.current });
						loadedAt.current = Date.now();
						p.loadVideoById({ videoId: loaded.current, startSeconds: startRef.current ?? 0 });
					}
					return;
				}
				if (range && (t >= range.end || state === ENDED)) {
					debug("range end", { t, range, state });
					p.seekTo(range.start, true);
					if (state === ENDED) p.playVideo();
					loopEndRef.current?.();
				}
				// シークの直後の読み込み中（BUFFERING）も流れている扱いにする（ボタンが一瞬 ▶ に戻らないように）
				tickRef.current(t, state === PLAYING || state === BUFFERING);
			};
			const onVisible = () => {
				debug("visibilitychange");
				const p = player.current;
				if (document.visibilityState !== "visible" || !p || !ready.current || waiting.current) return;
				check(p);
				// 裏にいる間に始められなかった再生を、戻ったときに流す（人が止めたものは流さない）
				const state = p.getPlayerState();
				if (!userPaused.current && (state === PAUSED || state === CUED || state === UNSTARTED)) {
					debug("resume on visible", { state });
					p.playVideo();
				}
			};
			const onFocus = () => debug("window focus");
			const onBlur = () => debug("window blur");
			document.addEventListener("visibilitychange", onVisible);
			window.addEventListener("focus", onFocus);
			window.addEventListener("blur", onBlur);

			loadApi()
				.then((YT) => {
					if (cancelled) return;
					const first = videoRef.current;
					const quiet = startsMuted();
					const p = new YT.Player(mount, {
						videoId: first,
						playerVars: {
							start: Math.floor(startRef.current ?? 0),
							autoplay: waitForTapRef.current && !soundWanted.current ? 0 : 1,
							mute: quiet ? 1 : 0,
							rel: 0,
							playsinline: 1,
							controls: 0,
							iv_load_policy: 3,
							disablekb: 1,
							cc_load_policy: 0,
							fs: 0,
						},
						events: {
							onError: (e) => {
								debug("error", e.data);
								errorRef.current();
							},
							onAutoplayBlocked: () => {
								// 準備ができる前の分は、onReady で流し始めたときにもう一度届く
								if (ready.current) onBlocked(p, "event");
							},
							onStateChange: (e) => debug("state", e.data, p.getVideoData?.()?.video_id, p.getCurrentTime().toFixed(1)),
							onReady: () => {
								debug("ready", first);
								ready.current = true;
								loaded.current = first;
								loadedAt.current = Date.now();
								if (volumeRef.current !== undefined) p.setVolume?.(volumeRef.current);
								if (soundWanted.current) p.unMute();
								else if (quiet) {
									p.mute();
									mutedRef.current(true);
								}
								ticker = setInterval(() => check(p), TICK_MS);
								if (waitForTapRef.current && !soundWanted.current) {
									hold(p);
									return;
								}
								// 準備ができる前に次の動画へ進んでいたら、もう待たない
								setWaiting(false);
								// 合図が先に届いても見落とさないよう、流し始める前に見張る
								watchAutoplay(p);
								// 読み込み中に動画が変わっていたら、今の動画を読み込む
								if (videoRef.current !== first) {
									loaded.current = videoRef.current;
									p.loadVideoById({ videoId: videoRef.current, startSeconds: startRef.current ?? 0 });
								} else p.playVideo();
							},
						},
					});
					player.current = p;
				})
				.catch(() => !cancelled && apiErrorRef.current?.());

			return () => {
				cancelled = true;
				clearTimeout(graceTimer.current);
				clearInterval(ticker);
				document.removeEventListener("visibilitychange", onVisible);
				window.removeEventListener("focus", onFocus);
				window.removeEventListener("blur", onBlur);
				ready.current = false;
				const p = player.current;
				// iframe は mount と置き換わっているので、本体を消さないと音が残ることがある
				const iframe = p?.getIframe?.();
				p?.destroy();
				iframe?.remove();
				player.current = null;
				mount.remove();
			};
			// oxlint-disable-next-line react/exhaustive-deps -- プレーヤーは1回だけ作る。watchAutoplay・onBlocked・hold は ref しか読まない
		}, []);

		useEffect(() => {
			const p = player.current;
			if (!p || !ready.current || loaded.current === videoId) return;
			tapped.current = false;
			if (waiting.current && waitForTapRef.current) {
				hold(p);
				return;
			}
			if (waiting.current) setWaiting(false);
			debug("load", videoId, startRef.current);
			loaded.current = videoId;
			loadedAt.current = Date.now();
			userPaused.current = false;
			watchAutoplay(p);
			p.loadVideoById({ videoId, startSeconds: startRef.current ?? 0 });
			// oxlint-disable-next-line react/exhaustive-deps -- 動画が変わったときだけ読み込み直す
		}, [videoId]);

		useEffect(() => {
			volumeRef.current = volume;
			if (volume !== undefined && player.current && ready.current) player.current.setVolume?.(volume);
		}, [volume]);

		useImperativeHandle(ref, () => ({
			playFrom: (seconds) => {
				if (!player.current || !ready.current) return;
				userPaused.current = false;
				if (waiting.current) {
					setWaiting(false);
					watchAutoplay(player.current);
				}
				player.current.seekTo(seconds, true);
				player.current.playVideo();
			},
			pause: () => {
				if (!player.current || !ready.current) return;
				userPaused.current = true;
				clearTimeout(graceTimer.current);
				player.current.pauseVideo();
			},
			toggle: () => {
				if (!player.current || !ready.current) return;
				userPaused.current = player.current.getPlayerState() === PLAYING;
				if (userPaused.current) {
					clearTimeout(graceTimer.current);
					player.current.pauseVideo();
				} else player.current.playVideo();
			},
			load: (id, start) => {
				if (!player.current || !ready.current) return;
				loaded.current = id;
				loadedAt.current = Date.now();
				player.current.loadVideoById({ videoId: id, startSeconds: start });
			},
			currentTime: () => (player.current && ready.current ? player.current.getCurrentTime() : 0),
			unmute: () => {
				if (player.current && ready.current) {
					player.current.unMute();
					player.current.playVideo();
				} else soundWanted.current = true;
				mutedRef.current(false);
			},
			listen: () => {
				setWaiting(false);
				mutedRef.current(false);
				const p = player.current;
				if (!p || !ready.current) {
					soundWanted.current = true;
					return;
				}
				tapped.current = true;
				userPaused.current = false;
				p.unMute();
				watchAutoplay(p);
				p.playVideo();
			},
		}));

		return <div className="player" ref={holder} />;
	},
);

export default YouTubePlayer;
