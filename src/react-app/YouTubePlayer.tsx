import { forwardRef, useEffect, useImperativeHandle, useRef } from "react";

type YTPlayer = {
	seekTo: (seconds: number, allowSeekAhead: boolean) => void;
	playVideo: () => void;
	pauseVideo: () => void;
	loadVideoById: (opts: { videoId: string; startSeconds?: number }) => void;
	mute: () => void;
	unMute: () => void;
	isMuted: () => boolean;
	setVolume?: (volume: number) => void;
	getCurrentTime: () => number;
	getPlayerState: () => number;
	getIframe?: () => HTMLIFrameElement | null;
	destroy: () => void;
};

type YTNamespace = {
	Player: new (
		el: HTMLElement,
		opts: {
			videoId: string;
			playerVars?: Record<string, number | string>;
			events?: { onReady?: () => void; onError?: (e: { data: number }) => void };
		},
	) => YTPlayer;
};

declare global {
	interface Window {
		YT?: YTNamespace;
		onYouTubeIframeAPIReady?: () => void;
	}
}

const ENDED = 0;
const PLAYING = 1;
const BUFFERING = 3;
const AUTOPLAY_GRACE_MS = 1200;
// 2本目からは読み込みに時間がかかることがあるので、止められたと決めるまで長めに待つ
const RELOAD_GRACE_MS = 3000;
const TICK_MS = 200;

let apiReady: Promise<YTNamespace> | null = null;

const loadApi = () => {
	if (apiReady) return apiReady;
	apiReady = new Promise((resolve) => {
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
};

type Props = {
	/** 変わっても作り直さず、同じプレーヤーで読み込み直す（iPhone で一度出した音を保つため） */
	videoId: string;
	startAt?: number;
	loop: Range | null;
	onTick: (seconds: number, playing: boolean) => void;
	onMuted: (muted: boolean) => void;
	onUnplayable: () => void;
	/** 区間の終わり（か動画の終わり）まで流れたとき。渡すと、くり返しの前に呼ぶ */
	onLoopEnd?: () => void;
	volume?: number;
};

const YouTubePlayer = forwardRef<PlayerHandle, Props>(({ videoId, startAt, loop, onTick, onMuted, onUnplayable, onLoopEnd, volume }, ref) => {
	const holder = useRef<HTMLDivElement>(null);
	const player = useRef<YTPlayer | null>(null);
	const ready = useRef(false);
	const startRef = useRef(startAt);
	const videoRef = useRef(videoId);
	const loaded = useRef<string | null>(null);
	const loopRef = useRef(loop);
	const tickRef = useRef(onTick);
	const mutedRef = useRef(onMuted);
	const errorRef = useRef(onUnplayable);
	const loopEndRef = useRef(onLoopEnd);
	const volumeRef = useRef(volume);

	useEffect(() => {
		startRef.current = startAt;
		videoRef.current = videoId;
		loopRef.current = loop;
		tickRef.current = onTick;
		mutedRef.current = onMuted;
		errorRef.current = onUnplayable;
		loopEndRef.current = onLoopEnd;
	});

	// 自動再生が止められたら、音を消して流し直す（ブラウザは触っていない音つき再生を止めることがある）
	const graceTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
	const watchAutoplay = (p: YTPlayer, wait = AUTOPLAY_GRACE_MS) => {
		clearTimeout(graceTimer.current);
		graceTimer.current = setTimeout(() => {
			const state = p.getPlayerState();
			if (state === PLAYING || state === BUFFERING) return;
			p.mute();
			p.playVideo();
			mutedRef.current(true);
		}, wait);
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
			if (range && (t >= range.end || state === ENDED)) {
				p.seekTo(range.start, true);
				if (state === ENDED) p.playVideo();
				loopEndRef.current?.();
			}
			// シークの直後の読み込み中（BUFFERING）も流れている扱いにする（ボタンが一瞬 ▶ に戻らないように）
			tickRef.current(t, state === PLAYING || state === BUFFERING);
		};
		const onVisible = () => {
			if (document.visibilityState === "visible" && player.current && ready.current) check(player.current);
		};
		document.addEventListener("visibilitychange", onVisible);

		loadApi().then((YT) => {
			if (cancelled) return;
			const first = videoRef.current;
			const p = new YT.Player(mount, {
				videoId: first,
				playerVars: {
					start: Math.floor(startRef.current ?? 0),
					autoplay: 1,
					rel: 0,
					playsinline: 1,
					controls: 0,
					iv_load_policy: 3,
					disablekb: 1,
					cc_load_policy: 0,
					fs: 0,
				},
				events: {
					onError: () => errorRef.current(),
					onReady: () => {
						ready.current = true;
						loaded.current = first;
						if (volumeRef.current !== undefined) p.setVolume?.(volumeRef.current);
						// 読み込み中に動画が変わっていたら、今の動画を読み込む
						if (videoRef.current !== first) {
							loaded.current = videoRef.current;
							p.loadVideoById({ videoId: videoRef.current, startSeconds: startRef.current ?? 0 });
						} else p.playVideo();
						watchAutoplay(p);
						ticker = setInterval(() => check(p), TICK_MS);
					},
				},
			});
			player.current = p;
		});

		return () => {
			cancelled = true;
			clearTimeout(graceTimer.current);
			clearInterval(ticker);
			document.removeEventListener("visibilitychange", onVisible);
			ready.current = false;
			const p = player.current;
			// iframe は mount と置き換わっているので、本体を消さないと音が残ることがある
			const iframe = p?.getIframe?.();
			p?.destroy();
			iframe?.remove();
			player.current = null;
			mount.remove();
		};
		// oxlint-disable-next-line react/exhaustive-deps -- プレーヤーは1回だけ作る。watchAutoplay は ref しか読まない
	}, []);

	useEffect(() => {
		const p = player.current;
		if (!p || !ready.current || loaded.current === videoId) return;
		loaded.current = videoId;
		p.loadVideoById({ videoId, startSeconds: startRef.current ?? 0 });
		watchAutoplay(p, RELOAD_GRACE_MS);
		// oxlint-disable-next-line react/exhaustive-deps -- 動画が変わったときだけ読み込み直す
	}, [videoId]);

	useEffect(() => {
		volumeRef.current = volume;
		if (volume !== undefined && player.current && ready.current) player.current.setVolume?.(volume);
	}, [volume]);

	useImperativeHandle(ref, () => ({
		playFrom: (seconds) => {
			if (!player.current || !ready.current) return;
			player.current.seekTo(seconds, true);
			player.current.playVideo();
		},
		pause: () => {
			if (!player.current || !ready.current) return;
			player.current.pauseVideo();
		},
		toggle: () => {
			if (!player.current || !ready.current) return;
			if (player.current.getPlayerState() === PLAYING) player.current.pauseVideo();
			else player.current.playVideo();
		},
		load: (id, start) => {
			if (!player.current || !ready.current) return;
			player.current.loadVideoById({ videoId: id, startSeconds: start });
		},
		currentTime: () => (player.current && ready.current ? player.current.getCurrentTime() : 0),
		unmute: () => {
			if (!player.current || !ready.current) return;
			player.current.unMute();
			player.current.playVideo();
			mutedRef.current(false);
		},
	}));

	return <div className="player" ref={holder} />;
});

export default YouTubePlayer;
