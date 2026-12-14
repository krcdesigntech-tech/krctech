import UIKit
import Capacitor
import WebKit

class SceneDelegate: UIResponder, UIWindowSceneDelegate {
    var window: UIWindow?

    func scene(_ scene: UIScene, willConnectTo session: UISceneSession, options connectionOptions: UIScene.ConnectionOptions) {
        guard let windowScene = scene as? UIWindowScene else { return }

        let window = UIWindow(windowScene: windowScene)
        window.rootViewController = CAPBridgeViewController()
        window.makeKeyAndVisible()
        self.window = window

        showFullSplashOverlay(in: window)

        SceneDelegateProxy.shared.scene(scene, willConnectTo: session, options: connectionOptions)
    }

    private var splashView: UIView?
    private var loadingObservation: NSKeyValueObservation?
    private var splashShownAt = Date()
    private var sawLoading = false

    /// 스플래시를 최소한 이만큼은 보여 준다(깜빡임 방지).
    private let minShow: TimeInterval = 1.2
    /// 사이트가 응답하지 않아도 이 시간이 지나면 걷어 낸다.
    private let maxShow: TimeInterval = 12
    /// 페이지를 받은 뒤 화면이 그려졌다는 신호(window.__krcAppReady)를 기다리는 최대 시간.
    private let readyWait: TimeInterval = 5
    private var polling = false

    /// Android MainActivity 와 같은 풀스크린 Splash 에셋(라이트·다크 자동)을 띄우고,
    /// 운영 사이트가 첫 화면을 그릴 때까지 유지한다(그 사이 흰 화면이 보이지 않게).
    /// 사이트의 BootSplash.tsx 가 같은 디자인의 웹 로딩 화면을 그린 뒤 window.__krcAppReady = true 로 알려 준다.
    private func showFullSplashOverlay(in window: UIWindow) {
        guard let splashImage = UIImage(named: "Splash") else { return }
        let view = UIImageView(frame: window.bounds)
        view.image = splashImage
        view.contentMode = .scaleAspectFill
        view.clipsToBounds = true
        view.autoresizingMask = [.flexibleWidth, .flexibleHeight]
        view.isUserInteractionEnabled = true // 로딩 중 터치 차단
        window.addSubview(view)
        splashView = view
        splashShownAt = Date()

        if let webView = (window.rootViewController as? CAPBridgeViewController)?.webView {
            sawLoading = webView.isLoading
            loadingObservation = webView.observe(\.isLoading, options: [.new]) { [weak self] wv, _ in
                DispatchQueue.main.async {
                    guard let self = self else { return }
                    if wv.isLoading { self.sawLoading = true; return }
                    guard self.sawLoading, !self.polling else { return }
                    self.polling = true
                    self.pollReady(wv, deadline: Date().addingTimeInterval(self.readyWait))
                }
            }
        }
        DispatchQueue.main.asyncAfter(deadline: .now() + maxShow) { [weak self] in self?.dismissSplash() }
    }

    /// 사이트가 첫 화면을 그렸는지 확인한다. 신호가 오지 않으면 readyWait 뒤에 걷어 낸다.
    private func pollReady(_ webView: WKWebView, deadline: Date) {
        guard splashView != nil else { return }
        if Date() >= deadline {
            dismissAfterMinimum()
            return
        }
        let js = "window.__krcAppReady === true ? (window.__krcBootOverlay === true ? 'overlay' : 'ready') : ''"
        webView.evaluateJavaScript(js) { [weak self, weak webView] result, _ in
            guard let self = self else { return }
            let state = result as? String ?? ""
            if state == "overlay" {
                // 웹 로딩 화면(BootSplash)이 같은 그림으로 이어받았다 — 최소 표시 시간 없이 바로 넘긴다.
                self.dismissSplash(fade: 0.15)
            } else if state == "ready" {
                self.dismissAfterMinimum()
            } else if let webView = webView {
                DispatchQueue.main.asyncAfter(deadline: .now() + 0.15) { self.pollReady(webView, deadline: deadline) }
            }
        }
    }

    private func dismissAfterMinimum() {
        let elapsed = Date().timeIntervalSince(splashShownAt)
        DispatchQueue.main.asyncAfter(deadline: .now() + max(0, minShow - elapsed)) { [weak self] in
            self?.dismissSplash()
        }
    }

    private func dismissSplash(fade: TimeInterval = 0.3) {
        loadingObservation?.invalidate()
        loadingObservation = nil
        guard let view = splashView else { return }
        splashView = nil
        UIView.animate(withDuration: fade, animations: {
            view.alpha = 0
        }, completion: { _ in
            view.removeFromSuperview()
        })
    }

    func scene(_ scene: UIScene, openURLContexts URLContexts: Set<UIOpenURLContext>) {
        SceneDelegateProxy.shared.scene(scene, openURLContexts: URLContexts)
    }

    func scene(_ scene: UIScene, continue userActivity: NSUserActivity) {
        SceneDelegateProxy.shared.scene(scene, continue: userActivity)
    }
}
