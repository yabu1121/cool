import SwiftUI
import UIKit

// ナビゲーションバーを隠した画面（曲のページなど）でも、左端からのスワイプで戻れるようにする。
// バーを隠すと UIKit が戻るジェスチャーを止めるので、止める判定（delegate）を自分で持ち、1つ前の画面があるときだけ効かせる。
// iOS 26 からは画面のどこからでも戻れる interactiveContentPopGestureRecognizer があり、こちらも同じように扱う
extension UINavigationController: @retroactive UIGestureRecognizerDelegate {
    override open func viewDidLoad() {
        super.viewDidLoad()
        adoptPopGestures()
    }

    func adoptPopGestures() {
        interactivePopGestureRecognizer?.delegate = self
        interactivePopGestureRecognizer?.isEnabled = true
        if #available(iOS 26.0, *) {
            interactiveContentPopGestureRecognizer?.delegate = self
            interactiveContentPopGestureRecognizer?.isEnabled = true
        }
    }

    public func gestureRecognizerShouldBegin(_ gestureRecognizer: UIGestureRecognizer) -> Bool {
        // 一番上の画面では戻る先がない。移っている途中に重ねて始めると画面が固まるので、そのときも始めない
        viewControllers.count > 1 && transitionCoordinator == nil
    }

    /// バーを隠した画面（曲のページ）は円盤やバーを横になぞるので、画面のどこからでも戻るジェスチャーには、左端で触れた指だけを渡す
    public func gestureRecognizer(_ gestureRecognizer: UIGestureRecognizer, shouldReceive touch: UITouch) -> Bool {
        if #available(iOS 26.0, *), isNavigationBarHidden, gestureRecognizer == interactiveContentPopGestureRecognizer {
            return touch.location(in: view).x < 30
        }
        return true
    }
}

/// 画面が出たときに、戻るジェスチャーを効く状態に戻す（バーを隠した画面では SwiftUI が止める）
struct SwipeBackEnabler: UIViewControllerRepresentable {
    func makeUIViewController(context: Context) -> Probe { Probe() }
    func updateUIViewController(_ vc: Probe, context: Context) {}

    final class Probe: UIViewController {
        override func viewDidAppear(_ animated: Bool) {
            super.viewDidAppear(animated)
            navigationController?.adoptPopGestures()
        }
    }
}
