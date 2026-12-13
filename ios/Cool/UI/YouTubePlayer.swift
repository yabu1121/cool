import SwiftUI
import WebKit

@MainActor
final class PlayerController: ObservableObject {
    @Published var time: Double = 0
    @Published var playing = false
    @Published var failed = false
    /// 区間の終わり（か動画の終わり）まで流れて頭に戻るたびに増える
    @Published var loopEnds = 0
    fileprivate weak var webView: WKWebView?

    private func call(_ js: String) { webView?.evaluateJavaScript(js) }

    func setLoop(_ start: Double?, _ end: Double?) {
        if let start, let end, start.isFinite, end.isFinite { call("setLoop(\(start),\(end))") } else { call("setLoop(null,null)") }
    }

    /// くり返す区間だけ変える（流す位置は動かさない）
    func setRange(_ start: Double?, _ end: Double?) {
        if let start, let end, start.isFinite, end.isFinite { call("setRange(\(start),\(end))") } else { call("setRange(null,null)") }
    }

    func playFrom(_ t: Double) { if t.isFinite { call("playFrom(\(t))") } }

    func toggle() { call("toggle()") }
    func seek(_ t: Double) { if t.isFinite { call("seek(\(t))") } }
}

struct YouTubePlayer: UIViewRepresentable {
    let videoId: String
    let start: Double
    var loop: (Double, Double)?
    @ObservedObject var controller: PlayerController

    func makeCoordinator() -> Coordinator { Coordinator(controller: controller) }

    func makeUIView(context: Context) -> WKWebView {
        let config = WKWebViewConfiguration()
        config.allowsInlineMediaPlayback = true
        config.mediaTypesRequiringUserActionForPlayback = []
        config.userContentController.add(context.coordinator, name: "yt")
        let web = WKWebView(frame: .zero, configuration: config)
        web.isOpaque = false
        web.backgroundColor = .black
        web.scrollView.isScrollEnabled = false
        controller.webView = web
        if let html { web.loadHTMLString(html, baseURL: API.base) } else { controller.failed = true }
        return web
    }

    func updateUIView(_ web: WKWebView, context: Context) {}

    static func dismantleUIView(_ web: WKWebView, coordinator: Coordinator) {
        web.configuration.userContentController.removeScriptMessageHandler(forName: "yt")
        web.loadHTMLString("", baseURL: nil)
    }

    private var html: String? {
        guard videoId.range(of: "^[A-Za-z0-9_-]{11}$", options: .regularExpression) != nil,
              let idJSON = String(data: (try? JSONEncoder().encode(videoId)) ?? Data(), encoding: .utf8)
        else { return nil }
        let startSec = max(0, Int(start.isFinite ? start : 0))
        let loopJS = loop.flatMap { $0.0.isFinite && $0.1.isFinite ? "loopS=\($0.0);loopE=\($0.1);" : nil } ?? ""
        return """
        <!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1,user-scalable=no">
        <style>html,body{margin:0;height:100%;background:#000}#p{position:absolute;inset:0;width:100%;height:100%}</style></head>
        <body><div id="p"></div><script src="https://www.youtube.com/iframe_api"></script><script>
        var player,loopS=null,loopE=null;\(loopJS)
        function post(){try{window.webkit.messageHandlers.yt.postMessage({t:player.getCurrentTime?player.getCurrentTime():0,s:player.getPlayerState?player.getPlayerState():-1})}catch(e){}}
        function onYouTubeIframeAPIReady(){player=new YT.Player('p',{videoId:\(idJSON),playerVars:{start:\(startSec),autoplay:1,playsinline:1,controls:0,rel:0,iv_load_policy:3,disablekb:1,cc_load_policy:0,fs:0},
        events:{onReady:function(){player.playVideo();},onStateChange:post,onError:function(){window.webkit.messageHandlers.yt.postMessage({e:1})}}});
        setInterval(function(){if(!player||!player.getCurrentTime)return;var t=player.getCurrentTime();var st=player.getPlayerState?player.getPlayerState():-1;if(loopE!==null&&(t>=loopE||st===0)){player.seekTo(loopS,true);if(st===0)player.playVideo();try{window.webkit.messageHandlers.yt.postMessage({l:1})}catch(e){}}post();},250);}
        function setLoop(s,e){loopS=s;loopE=e;if(s!==null){player.seekTo(s,true);player.playVideo();}}
        function toggle(){if(player.getPlayerState()==1){player.pauseVideo();}else{player.playVideo();}}
        function seek(t){player.seekTo(t,true);}
        function setRange(s,e){loopS=s;loopE=e;}
        function playFrom(t){player.seekTo(t,true);player.playVideo();}
        </script></body></html>
        """
    }

    final class Coordinator: NSObject, WKScriptMessageHandler {
        let controller: PlayerController
        init(controller: PlayerController) { self.controller = controller }

        func userContentController(_ ucc: WKUserContentController, didReceive message: WKScriptMessage) {
            guard let d = message.body as? [String: Any] else { return }
            Task { @MainActor in
                if d["e"] != nil { controller.failed = true; return }
                if d["l"] != nil { controller.loopEnds += 1; return }
                if let t = d["t"] as? Double { controller.time = t }
                if let s = d["s"] as? Int { controller.playing = s == 1 || s == 3 }
            }
        }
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
