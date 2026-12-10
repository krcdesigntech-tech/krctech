import UIKit
import Capacitor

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

    /// Android MainActivity 와 동일하게 풀스크린 Splash 에셋(라이트·다크 자동)을
    /// 1.2초간 표시한 뒤 0.3초 페이드아웃한다 (iOS LaunchScreen 캐시 영향도 우회).
    private func showFullSplashOverlay(in window: UIWindow) {
        guard let splashImage = UIImage(named: "Splash") else { return }
        let splashView = UIImageView(frame: window.bounds)
        splashView.image = splashImage
        splashView.contentMode = .scaleAspectFill
        splashView.clipsToBounds = true
        splashView.autoresizingMask = [.flexibleWidth, .flexibleHeight]
        splashView.isUserInteractionEnabled = false
        window.addSubview(splashView)

        DispatchQueue.main.asyncAfter(deadline: .now() + 1.2) {
            UIView.animate(withDuration: 0.3, animations: {
                splashView.alpha = 0
            }, completion: { _ in
                splashView.removeFromSuperview()
            })
        }
    }

    func scene(_ scene: UIScene, openURLContexts URLContexts: Set<UIOpenURLContext>) {
        SceneDelegateProxy.shared.scene(scene, openURLContexts: URLContexts)
    }

    func scene(_ scene: UIScene, continue userActivity: NSUserActivity) {
        SceneDelegateProxy.shared.scene(scene, continue: userActivity)
    }
}
