import { forwardRef, useEffect, useImperativeHandle, useRef } from "react";

type YTPlayer = {
	seekTo: (seconds: number, allowSeekAhead: boolean) => void;
	playVideo: () => void;
	pauseVideo: () => void;
	loadVideoById: (opts: { videoId: string; startSeconds?: number }) => void;
	mute: () => void;
	unMute: () => void;
	isMuted: () => boolean;
	getCurrentTime: () => number;
	getPlayerState: () => number;
	destroy: () => void;
	unloadModule?: (name: string) => void;
	setOption?: (module: string, option: string, value: unknown) => void;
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

const PLAYING = 1;
const BUFFERING = 3;
const AUTOPLAY_GRACE_MS = 1200;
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
	load: (videoId: string, start: number) => void;
	currentTime: () => number;
	unmute: () => void;
};

type Props = {
	videoId: string;
	startAt?: number;
	loop: Range | null;
	onTick: (seconds: number, playing: boolean) => void;
	onMuted: (muted: boolean) => void;
	onUnplayable: () => void;
};

const YouTubePlayer = forwardRef<PlayerHandle, Props>(({ videoId, startAt, loop, onTick, onMuted, onUnplayable }, ref) => {
	const holder = useRef<HTMLDivElement>(null);
	const player = useRef<YTPlayer | null>(null);
	const ready = useRef(false);
	const initialStart = useRef(startAt);
	const loopRef = useRef(loop);
	const tickRef = useRef(onTick);
	const mutedRef = useRef(onMuted);
	const errorRef = useRef(onUnplayable);

	useEffect(() => {
		loopRef.current = loop;
		tickRef.current = onTick;
		mutedRef.current = onMuted;
		errorRef.current = onUnplayable;
	});

	useEffect(() => {
		let cancelled = false;
		let grace: ReturnType<typeof setTimeout> | undefined;
		let ticker: ReturnType<typeof setInterval> | undefined;
		const mount = document.createElement("div");
		holder.current?.appendChild(mount);

		loadApi().then((YT) => {
			if (cancelled) return;
			let captionChecks = 20;
			const hideCaptions = () => {
				try {
					p.setOption?.("captions", "track", {});
					p.unloadModule?.("captions");
				} catch {
					captionChecks = 0;
				}
			};
			const p = new YT.Player(mount, {
				videoId,
				playerVars: { start: Math.floor(initialStart.current ?? 0), autoplay: 1, rel: 0, playsinline: 1, controls: 0, iv_load_policy: 3, disablekb: 1, cc_load_policy: 0, fs: 0 },
				events: {
					onError: () => errorRef.current(),
					onReady: () => {
						ready.current = true;
						hideCaptions();
						p.playVideo();
						grace = setTimeout(() => {
							const state = p.getPlayerState();
							if (state === PLAYING || state === BUFFERING) return;
							p.mute();
							p.playVideo();
							mutedRef.current(true);
						}, AUTOPLAY_GRACE_MS);
						ticker = setInterval(() => {
							const t = p.getCurrentTime();
							const range = loopRef.current;
							if (range && t >= range.end) p.seekTo(range.start, true);
							tickRef.current(t, p.getPlayerState() === PLAYING);
							if (captionChecks > 0) {
								captionChecks -= 1;
								hideCaptions();
							}
						}, TICK_MS);
					},
				},
			});
			player.current = p;
		});

		return () => {
			cancelled = true;
			clearTimeout(grace);
			clearInterval(ticker);
			ready.current = false;
			player.current?.destroy();
			player.current = null;
			mount.remove();
		};
	}, [videoId]);

	useImperativeHandle(ref, () => ({
		playFrom: (seconds) => {
			if (!player.current || !ready.current) return;
			player.current.seekTo(seconds, true);
			player.current.playVideo();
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
