import { test as base } from "@playwright/test";

const FAKE_YT = `
(() => {
  class Player {
    constructor(el, opts) {
      window.__ytCreated = (window.__ytCreated || 0) + 1; window.__ytPlayer = this; window.__ytLoads = [opts.videoId]; this.vid = opts.videoId;
      this.opts = opts; this.t = (opts.playerVars && opts.playerVars.start) || 0; this.state = -1; this.muted = false;
      const box = document.createElement("div"); box.className = "fake-yt"; box.style.cssText = "position:absolute;inset:0;background:#333";
      el.replaceWith(box); this.box = box;
      setInterval(() => { if (this.state === 1) this.t += 0.25; }, 250);
      setTimeout(() => opts.events && opts.events.onReady && opts.events.onReady(), 50);
    }
    playVideo() { window.__ytPlays = (window.__ytPlays || 0) + 1; if (window.__blockAutoplay && (window.__blockAutoplay === "always" || !this.muted)) { window.__ytBlockedAt = window.__ytBlockedAt || performance.now(); setTimeout(() => this.opts.events.onAutoplayBlocked && this.opts.events.onAutoplayBlocked(), 20); return; } if (window.__forceMuted && !this.muted) return; this.state = 1; } pauseVideo() { this.state = 2; }
    seekTo(s) { this.t = s; } loadVideoById(o) { window.__ytLoads.push(o.videoId); if (window.__ytStartDelay) { this.vid = o.videoId; this.t = o.startSeconds || 0; this.state = -1; setTimeout(() => { this.state = 1; }, window.__ytStartDelay); return; } if (window.__ytLoadDelay) { setTimeout(() => { this.vid = o.videoId; this.t = o.startSeconds || 0; }, window.__ytLoadDelay); } else { this.vid = o.videoId; this.t = o.startSeconds || 0; } this.state = 1; }
    cueVideoById(o) { this.vid = o.videoId; this.t = o.startSeconds || 0; this.state = 5; }
    getVideoData() { return { video_id: this.vid }; }
    mute() { this.muted = true; window.__ytMutedAt = window.__ytMutedAt || performance.now(); } unMute() { this.muted = false; } isMuted() { return this.muted; }
    getCurrentTime() { return this.t; } getPlayerState() { return this.state; } destroy() { this.box.remove(); }
    setOption() {} unloadModule() {}
    setVolume(v) { window.__ytVolume = v; }
  }
  window.YT = { Player, PlayerState: { PLAYING: 1, PAUSED: 2, BUFFERING: 3 } };
  window.onYouTubeIframeAPIReady && window.onYouTubeIframeAPIReady();
})();
`;

export const test = base.extend({
	page: async ({ page }, provide) => {
		await page.route("https://www.youtube.com/iframe_api", (r) => r.fulfill({ contentType: "text/javascript", body: FAKE_YT }));
		// 初めての人への案内は、ほかのテストの画面を変えるので見たことにしておく（feed-guide.spec.ts と cut-guide.spec.ts で確かめる）
		await page.addInitScript(() => {
			localStorage.setItem("cool:feed-guide-seen", "1");
			localStorage.setItem("cool:cut-guide-seen", "1");
		});
		await provide(page);
		// 差し替えの中で本物の応答を待っているあいだにテストが終わると、次のテストの失敗として出る（CI のように遅いと起きる）
		await page.unrouteAll({ behavior: "ignoreErrors" });
	},
});

export { expect } from "@playwright/test";
