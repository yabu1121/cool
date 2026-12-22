import SwiftUI
import WebKit

/// 流している位置だけを知らせる。フィードの進みの行・曲のページのバーと円盤が見る。
/// プレーヤーから位置が届くのは 0.25 秒ごとなので、そのあいだは届いた時刻からの経過で線形に補間する（at(_:)）。
/// 見る側は TimelineView(.animation(paused: !running)) で毎フレーム at(date) を描く
@MainActor
final class PlayerClock: ObservableObject {
    /// 最後に届いた（か、送った）位置
    @Published private(set) var time: Double = 0
    /// 流れているか。止まっている間は補間しない
    @Published private(set) var running = false
    /// time を受け取った時刻
    private var stamp = Date()

    /// その時刻の位置
    func at(_ date: Date) -> Double {
        guard running else { return time }
        // 位置が次に届くまでの分だけ進める。届かなくなっても 1 秒より先へは進めない
        return time + min(1, max(0, date.timeIntervalSince(stamp)))
    }

    /// プレーヤーから位置が届いたとき
    func receive(_ t: Double) {
        stamp = Date()
        if time != t { time = t }
    }

    /// 送った・なぞった位置へ、届くのを待たずにすぐ合わせる
    func jump(_ t: Double) {
        stamp = Date()
        time = t
    }

    func setRunning(_ on: Bool) {
        guard running != on else { return }
        // 止めたときは、そこまで補間した位置で止める（届いた位置へ戻って跳ねないように）
        if !on { time = at(Date()) }
        stamp = Date()
        running = on
    }
}

@MainActor
final class PlayerController: ObservableObject {
    @Published var time: Double = 0
    @Published var playing = false
    @Published var failed = false
    /// 区間の終わり（か動画の終わり）まで流れて頭に戻るたびに増える
    @Published var loopEnds = 0
    /// 音を消して流しているか
    @Published var muted = false
    fileprivate weak var webView: WKWebView?
    /// 流している位置を知らせるか。フィードは使わないので切って、0.25秒ごとに画面を作り直さないようにする
    let publishesTime: Bool

    /// 音を消して始めるか
    let startsMuted: Bool

    /// 流している位置。publishesTime を切っていても、これだけは知らせる（見る画面だけが作り直される）
    let clock = PlayerClock()

    init(publishesTime: Bool = true, startsMuted: Bool = false) {
        self.publishesTime = publishesTime
        self.startsMuted = startsMuted || PlayerController.silent
    }

    /// 開発中（DEBUG）は動画の音を鳴らさない。音を確かめたいときだけ COOL_SOUND=1 で起動する
    static let silent: Bool = {
        #if DEBUG
        return ProcessInfo.processInfo.environment["COOL_SOUND"] != "1"
        #else
        return false
        #endif
    }()

    private func call(_ js: String) { webView?.evaluateJavaScript(js) }

    func setLoop(_ start: Double?, _ end: Double?) {
        if let start, let end, start.isFinite, end.isFinite { call("setLoop(\(start),\(end))") } else { call("setLoop(null,null)") }
    }

    /// くり返す区間だけ変える（流す位置は動かさない）
    func setRange(_ start: Double?, _ end: Double?) {
        if let start, let end, start.isFinite, end.isFinite { call("setRange(\(start),\(end))") } else { call("setRange(null,null)") }
    }

    func playFrom(_ t: Double) {
        guard t.isFinite else { return }
        jump(t)
        call("playFrom(\(t))")
    }

    func toggle() { call("toggle()") }

    /// 止めておく／流し直す。止めている間に読み込みが終わっても、勝手に流れ出さない
    func hold() { call("pause()") }
    func release() { call("play()") }

    /// 音を出す。開発中は出さない
    func unmute() {
        guard !PlayerController.silent else { return }
        call("unmute()")
    }
    func seek(_ t: Double) {
        guard t.isFinite else { return }
        jump(t)
        call("seek(\(t))")
    }

    /// 送った位置を、届くのを待たずに出す
    private func jump(_ t: Double) {
        if publishesTime { time = t }
        clock.jump(t)
    }

    fileprivate func receive(_ d: [String: Any]) {
        // 差し替える前の動画から遅れて届いた知らせは捨てる（区間の終わりを数えて、次の切り抜きを飛ばさないように）
        if let g = d["g"] as? Int, g != generation { return }
        if d["e"] != nil {
            failed = true
            // 同じ切り抜きへ戻ったときに読み直せるよう、読み込んだ印を消す
            loaded = nil
            return
        }
        if d["l"] != nil { loopEnds += 1; return }
        // 差し替えた動画が区間の頭で流れ出すまでは、前の動画の位置と状態を知らせない
        if d["a"] as? Bool == false {
            if playing { playing = false }
            clock.setRunning(false)
            return
        }
        if let m = d["m"] as? Bool, m != muted { muted = m }
        if let t = d["t"] as? Double {
            if publishesTime { time = t }
            clock.receive(t)
        }
        if let s = d["s"] as? Int {
            let p = s == 1 || s == 3
            if playing != p { playing = p }
            clock.setRunning(p)
            if p { loading = false }
        }
    }

    // MARK: フィードの1つだけのプレーヤー

    /// フィードで使い回す WebView。切り抜きが変わっても作り直さず、動画だけ差し替える
    private var shared: WKWebView?
    private var handler: PlayerMessageHandler?
    /// いま WebView を置いている枠（今の1枚の動画の場所）
    fileprivate weak var owner: PlayerSlot?
    private var loaded: String?
    /// 止める理由。hidden はフィードが見えていないとき、offscreen は今の1枚に動画がなく枠が消えたとき。
    /// どちらかがあれば止め、どちらもなくなったら、止める前に流れていれば流し直す
    private var hidden = false
    private var offscreen = false
    private var resumeOnShow = false
    /// 差し替えてから流れ出すまで
    private var loading = false
    /// 差し替えるたびに増やす。WebView からの知らせに付いてくる
    private var generation = 0
    /// ページの関数が使えるようになったか。読めるまでに送った命令は捨てられるので、最後の差し替えと止める・流すだけを覚えておく
    private var pageReady = false
    private var pendingLoad: String?
    private var pendingHold: String?
    /// 最後に渡した動画と区間。WebView の中身が落ちたとき、作り直して読み直すのに使う
    private var last: (videoId: String, start: Double, end: Double)?
    private var navigation: PlayerNavigationDelegate?

    /// 動画と区間を渡す。同じものなら何もしない
    func load(_ videoId: String, start: Double, end: Double) {
        let key = "\(videoId)@\(start)-\(end)"
        guard key != loaded else { return }
        loaded = key
        last = (videoId, start, end)
        // 新しい1枚の進みは、区間の頭から出す（前の動画の位置を引き継がない）
        clock.setRunning(false)
        clock.jump(start)
        failed = false
        playing = false
        loading = true
        guard let json = PlayerHTML.idJSON(videoId), start.isFinite, end.isFinite else {
            failed = true
            return
        }
        if shared != nil {
            generation += 1
            run("load(\(json),\(start),\(start),\(end),\(generation))")
            return
        }
        let web = PlayerHTML.makeWebView(handler: messageHandler(), background: .black)
        let nav = PlayerNavigationDelegate(self)
        navigation = nav
        web.navigationDelegate = nav
        shared = web
        webView = web
        pageReady = false
        pendingLoad = nil
        web.loadHTMLString(PlayerHTML.page(idJSON: json, start: start, loop: (start, end), muted: startsMuted, generation: generation), baseURL: API.base)
        owner.map(attach)
    }

    /// ページの関数が使えるようになったら、読めるまでに送った命令を流す
    fileprivate func pageLoaded() {
        pageReady = true
        if let js = pendingLoad { shared?.evaluateJavaScript(js) }
        if let js = pendingHold { shared?.evaluateJavaScript(js) }
        pendingLoad = nil
        pendingHold = nil
    }

    /// WebView の中身（動画を流す裏の処理）がメモリ不足などで落ちると、画面が黒いまま何も流れなくなる。
    /// 作り直して、最後に渡した切り抜きを読み直す
    fileprivate func processDied() {
        shared?.removeFromSuperview()
        shared = nil
        webView = nil
        loaded = nil
        generation += 1
        guard let last else { return }
        load(last.videoId, start: last.start, end: last.end)
        if hidden || offscreen { run("pause()") }
    }

    /// 1つだけのプレーヤーの置き場所を、今の1枚の枠へ移す
    fileprivate func claim(_ slot: PlayerSlot) {
        owner = slot
        // 窓に載る前でも移しておく（前の1枚の枠に残ると、前の枠で次の動画が流れ、今の枠が黒いままになる）
        attach(slot)
    }

    fileprivate func attach(_ slot: PlayerSlot) {
        guard owner === slot, let shared else { return }
        if shared.superview !== slot {
            slot.addSubview(shared)
            shared.frame = slot.bounds
            shared.autoresizingMask = [.flexibleWidth, .flexibleHeight]
        }
        setOffscreen(false)
    }

    fileprivate func slotRemoved(_ slot: PlayerSlot) {
        guard owner === slot else { return }
        setOffscreen(true)
    }

    /// タブを替えたときや、上に別の画面を出したとき
    func setHidden(_ on: Bool) {
        let was = hidden || offscreen
        hidden = on
        update(was)
    }

    private func setOffscreen(_ on: Bool) {
        let was = hidden || offscreen
        offscreen = on
        update(was)
    }

    private func update(_ wasStopped: Bool) {
        let stopped = hidden || offscreen
        if stopped, !wasStopped {
            resumeOnShow = playing || loading
            run("pause()")
        } else if !stopped, wasStopped, resumeOnShow {
            resumeOnShow = false
            run("play()")
        }
    }

    private func run(_ js: String) {
        guard pageReady else {
            if js.hasPrefix("load(") { pendingLoad = js } else { pendingHold = js }
            return
        }
        shared?.evaluateJavaScript(js)
    }

    private func messageHandler() -> PlayerMessageHandler {
        if let handler { return handler }
        let h = PlayerMessageHandler(self)
        handler = h
        return h
    }
}

/// WebView から届く知らせを受ける。WebView の設定が強く持つので、プレーヤーは弱く持つ
final class PlayerMessageHandler: NSObject, WKScriptMessageHandler {
    weak var controller: PlayerController?
    init(_ controller: PlayerController) { self.controller = controller }

    func userContentController(_ ucc: WKUserContentController, didReceive message: WKScriptMessage) {
        guard let d = message.body as? [String: Any] else { return }
        Task { @MainActor [weak controller] in controller?.receive(d) }
    }
}

/// フィードのプレーヤーのページが読めたこと・中身が落ちたことを受ける。プレーヤーは弱く持つ
final class PlayerNavigationDelegate: NSObject, WKNavigationDelegate {
    weak var controller: PlayerController?
    init(_ controller: PlayerController) { self.controller = controller }

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        Task { @MainActor [weak controller] in controller?.pageLoaded() }
    }

    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
        Task { @MainActor [weak controller] in controller?.processDied() }
    }
}

private enum PlayerHTML {
    static func idJSON(_ videoId: String) -> String? {
        guard videoId.range(of: "^[A-Za-z0-9_-]{11}$", options: .regularExpression) != nil else { return nil }
        return String(data: (try? JSONEncoder().encode(videoId)) ?? Data(), encoding: .utf8)
    }

    static func makeWebView(handler: WKScriptMessageHandler, background: UIColor) -> WKWebView {
        let config = WKWebViewConfiguration()
        config.allowsInlineMediaPlayback = true
        config.mediaTypesRequiringUserActionForPlayback = []
        config.userContentController.add(handler, name: "yt")
        let web = WKWebView(frame: .zero, configuration: config)
        web.isOpaque = false
        web.backgroundColor = background
        web.scrollView.isScrollEnabled = false
        return web
    }

    /// load() で動画を差し替えたら、新しい動画が区間の中で流れ出すまで（armed になるまで）区間の終わりを見ない。
    /// 見ると、前の動画の位置が新しい区間の終わりを越えていて、すぐ次へ送ってしまう
    /// stuck() は、読み込みの輪が回ったまま8秒流れ始めない動画を読み直す。フィードでは3回だめなら流せない動画として知らせ、次へ送る。
    /// api() は YouTube の部品を読めなかったら読み直す（黒いまま戻らなくなるため）
    static func page(idJSON: String, start: Double, loop: (Double, Double)?, muted: Bool, generation: Int = 0) -> String {
        let muteVar = muted ? "mute:1," : ""
        let muteJS = muted ? "player.mute();" : ""
        let startSec = max(0, Int(start.isFinite ? start : 0))
        let loopJS = loop.flatMap { $0.0.isFinite && $0.1.isFinite ? "loopS=\($0.0);loopE=\($0.1);" : nil } ?? ""
        return """
        <!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1,user-scalable=no">
        <style>html,body{margin:0;height:100%;background:#000}#p{position:absolute;inset:0;width:100%;height:100%}</style>
        <link rel="preconnect" href="https://www.youtube.com"></head>
        <body><div id="p"></div><script>
        function api(){var s=document.createElement('script');s.src='https://www.youtube.com/iframe_api';s.onerror=function(){s.remove();setTimeout(api,3000);};document.head.appendChild(s);}
        var player,ready=false,hold=false,pending=null,gen=\(generation),want=\(idJSON),cur=\(idJSON),armed=true,wrong=0,stall=0,tries=0,loopS=null,loopE=null;\(loopJS)
        function msg(o){o.g=gen;try{window.webkit.messageHandlers.yt.postMessage(o)}catch(e){}}
        function post(){msg({t:player.getCurrentTime?player.getCurrentTime():0,s:player.getPlayerState?player.getPlayerState():-1,a:armed,m:player.isMuted?player.isMuted():false})}
        function onYouTubeIframeAPIReady(){player=new YT.Player('p',{videoId:\(idJSON),playerVars:{start:\(startSec),autoplay:1,\(muteVar)playsinline:1,controls:0,rel:0,iv_load_policy:3,disablekb:1,cc_load_policy:0,fs:0},
        events:{onReady:function(){ready=true;\(muteJS)if(pending){var p=pending;pending=null;load(p[0],p[1],p[2],p[3],p[4]);}else if(!hold){player.playVideo();}},onStateChange:post,onError:function(){msg({e:1})}}});
        setInterval(function(){if(!ready)return;var t=player.getCurrentTime();var st=player.getPlayerState?player.getPlayerState():-1;
        if(stuck(t,st))return;
        if(!armed){var d=player.getVideoData?player.getVideoData():null;if(d&&d.video_id===want&&st===1&&(loopS===null||(t>=loopS-1.5&&(loopE===null||t<loopE)))){armed=true;wrong=0;}else{fix(d,st);post();return;}}
        if(loopE!==null&&(t>=loopE||st===0)){player.seekTo(loopS,true);if(st===0)player.playVideo();msg({l:1})}post();},250);}
        function load(id,s,ls,le,g){gen=g;if(!ready){pending=[id,s,ls,le,g];return;}loopS=ls;loopE=le;want=id;armed=false;wrong=0;stall=0;tries=0;
        if(id===cur){player.seekTo(s,true);if(!hold)player.playVideo();}else{cur=id;if(hold){player.cueVideoById({videoId:id,startSeconds:s});}else{player.loadVideoById({videoId:id,startSeconds:s});}}}
        function stuck(t,st){if(hold||st===1||(armed&&(st===2||st===0))){stall=0;if(armed&&st===1)tries=0;return false;}
        if(++stall<32)return false;stall=0;if(++tries>3){if(!armed)msg({e:1});return true;}
        cur=want;player.loadVideoById({videoId:want,startSeconds:armed?(t||loopS||\(startSec)):(loopS===null?0:loopS)});return true;}
        function fix(d,st){if(hold||st!==1){wrong=0;return;}wrong++;if(wrong<5)return;wrong=0;
        if(d&&d.video_id!==want){cur=want;player.loadVideoById({videoId:want,startSeconds:loopS===null?0:loopS});}else if(loopS!==null){player.seekTo(loopS,true);}}
        function setLoop(s,e){loopS=s;loopE=e;if(s!==null){player.seekTo(s,true);player.playVideo();}}
        function toggle(){if(player.getPlayerState()==1){player.pauseVideo();}else{player.playVideo();}}
        function unmute(){if(ready){player.unMute();player.setVolume(100);post();}}
        function pause(){hold=true;if(ready)player.pauseVideo();}
        function play(){hold=false;if(ready)player.playVideo();}
        function seek(t){player.seekTo(t,true);}
        function setRange(s,e){loopS=s;loopE=e;}
        function playFrom(t){player.seekTo(t,true);player.playVideo();}
        api();
        </script></body></html>
        """
    }
}

/// 曲のページのプレーヤー。動画が変わったら作り直す（.id(videoId) で）
struct YouTubePlayer: UIViewRepresentable {
    let videoId: String
    let start: Double
    var loop: (Double, Double)?
    @ObservedObject var controller: PlayerController

    func makeCoordinator() -> PlayerMessageHandler { PlayerMessageHandler(controller) }

    func makeUIView(context: Context) -> WKWebView {
        let web = PlayerHTML.makeWebView(handler: context.coordinator, background: .black)
        controller.webView = web
        if let json = PlayerHTML.idJSON(videoId) {
            web.loadHTMLString(PlayerHTML.page(idJSON: json, start: start, loop: loop, muted: controller.startsMuted), baseURL: API.base)
        } else {
            controller.failed = true
        }
        return web
    }

    func updateUIView(_ web: WKWebView, context: Context) {}

    static func dismantleUIView(_ web: WKWebView, coordinator: PlayerMessageHandler) {
        web.configuration.userContentController.removeScriptMessageHandler(forName: "yt")
        web.loadHTMLString("", baseURL: nil)
    }
}

/// フィードの今の1枚の、動画の枠。ここへ1つだけのプレーヤーを移してくる
struct SharedPlayer: UIViewRepresentable {
    let controller: PlayerController
    let videoId: String
    let start: Double
    let end: Double

    func makeUIView(context: Context) -> PlayerSlot {
        let slot = PlayerSlot()
        slot.backgroundColor = .black
        slot.controller = controller
        controller.claim(slot)
        // 画面を作っている最中にプレーヤーの状態（@Published）を変えないよう、作り終えてから読み込む
        let (c, v, s, e) = (controller, videoId, start, end)
        DispatchQueue.main.async {
            guard c.owner === slot else { return }
            c.load(v, start: s, end: e)
        }
        return slot
    }

    // 次の1枚へ移る途中、前の1枚の枠も作り直される。そこから読み込むと、前の動画と区間に戻してしまう。
    // 動画を渡すのは、いまプレーヤーを置いている枠だけ
    func updateUIView(_ slot: PlayerSlot, context: Context) {
        guard controller.owner === slot else { return }
        let (c, v, s, e) = (controller, videoId, start, end)
        DispatchQueue.main.async {
            guard c.owner === slot else { return }
            c.load(v, start: s, end: e)
        }
    }

    static func dismantleUIView(_ slot: PlayerSlot, coordinator: ()) {
        slot.controller?.slotRemoved(slot)
    }
}

final class PlayerSlot: UIView {
    fileprivate weak var controller: PlayerController?

    override func didMoveToWindow() {
        super.didMoveToWindow()
        // 画面から外れたときは止めない（画面を移る途中で一瞬だけ外れることがあるため）。止めるのはフィードが決める
        if window != nil { controller?.attach(self) }
    }
}

struct VideoBox<Content: View>: View {
    @ViewBuilder var content: Content
    var body: some View {
        content
            .aspectRatio(16 / 9, contentMode: .fit)
            .background(Color.ink)
            .clipShape(RoundedRectangle(cornerRadius: 22, style: .continuous))
    }
}

/// 流している位置を毎フレーム補間して渡す。止まっている間は描き直さない
struct SmoothTime<Content: View>: View {
    @ObservedObject var clock: PlayerClock
    @ViewBuilder var content: (Double) -> Content

    var body: some View {
        TimelineView(.animation(paused: !clock.running)) { ctx in content(clock.at(ctx.date)) }
    }
}
