package kr.or.ekr.krctech;

import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;
import android.view.ViewGroup;
import android.webkit.WebView;
import android.widget.FrameLayout;
import android.widget.ImageView;
import com.getcapacitor.BridgeActivity;
import com.getcapacitor.WebViewListener;

public class MainActivity extends BridgeActivity {
    /** 스플래시를 최소한 이만큼은 보여 준다(깜빡임 방지). */
    private static final long MIN_SHOW_MS = 1200L;
    /** 사이트가 응답하지 않아도 이 시간이 지나면 걷어 낸다. */
    private static final long MAX_SHOW_MS = 12000L;
    /** 페이지를 받은 뒤 화면이 그려졌다는 신호(window.__krcAppReady)를 기다리는 최대 시간. */
    private static final long READY_WAIT_MS = 5000L;
    private static final long POLL_MS = 150L;
    /** 걷는 페이드 시간. 같은 디자인의 웹 로딩 화면이 덮고 있으면 짧게 넘긴다. */
    private static final long FADE_MS = 300L;
    private static final long FADE_OVERLAY_MS = 150L;
    /** "overlay" = 웹 로딩 화면(BootSplash)이 같은 그림으로 덮고 있음, "ready" = 화면이 그려짐, "" = 아직. */
    private static final String READY_JS =
        "window.__krcAppReady === true ? (window.__krcBootOverlay === true ? 'overlay' : 'ready') : ''";

    private final Handler handler = new Handler(Looper.getMainLooper());
    private ImageView splash;
    private long shownAt;
    private boolean dismissing;
    private boolean polling;
    private long fadeMs = FADE_MS;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        if (savedInstanceState == null) {
            showFullSplashOverlay();
        }
    }

    /**
     * Android 12+ 기본 OS 스플래시는 중앙 아이콘만 표시하고 풀스크린 이미지를 무시한다.
     * iOS 와 같은 풀스크린 스플래시(@drawable/splash, 라이트·다크 자동 선택)를 띄우고,
     * 운영 사이트가 첫 화면을 그릴 때까지 유지한다(그 사이 흰 화면이 보이지 않게).
     * 사이트의 BootSplash.tsx 가 같은 디자인의 웹 로딩 화면을 그린 뒤 window.__krcAppReady = true 로 알려 준다.
     */
    private void showFullSplashOverlay() {
        ViewGroup root = findViewById(android.R.id.content);
        if (root == null) return;

        splash = new ImageView(this);
        splash.setImageResource(R.drawable.splash);
        splash.setScaleType(ImageView.ScaleType.CENTER_CROP);
        splash.setClickable(true);
        splash.setFocusable(true);
        splash.setElevation(1000f);
        root.addView(splash, new FrameLayout.LayoutParams(
            ViewGroup.LayoutParams.MATCH_PARENT,
            ViewGroup.LayoutParams.MATCH_PARENT
        ));
        shownAt = SystemClock.uptimeMillis();

        if (getBridge() != null) {
            getBridge().addWebViewListener(new WebViewListener() {
                @Override
                public void onPageLoaded(WebView webView) {
                    if (polling || dismissing) return;
                    polling = true;
                    pollReady(webView, root, SystemClock.uptimeMillis() + READY_WAIT_MS);
                }
            });
        }
        handler.postDelayed(() -> dismissSplash(root), MAX_SHOW_MS);
    }

    /** 사이트가 첫 화면을 그렸는지 확인한다. 신호가 오지 않으면 READY_WAIT_MS 뒤에 걷어 낸다. */
    private void pollReady(WebView webView, ViewGroup root, long deadline) {
        if (dismissing) return;
        if (SystemClock.uptimeMillis() >= deadline) {
            dismissAfterMinimum(root);
            return;
        }
        webView.evaluateJavascript(READY_JS, (result) -> {
            if ("\"overlay\"".equals(result)) {
                // 웹 로딩 화면이 이어받았다 — 최소 표시 시간을 기다리지 않고 바로 넘긴다.
                fadeMs = FADE_OVERLAY_MS;
                dismissSplash(root);
            } else if ("\"ready\"".equals(result)) {
                dismissAfterMinimum(root);
            } else {
                handler.postDelayed(() -> pollReady(webView, root, deadline), POLL_MS);
            }
        });
    }

    private void dismissAfterMinimum(ViewGroup root) {
        long elapsed = SystemClock.uptimeMillis() - shownAt;
        handler.postDelayed(() -> dismissSplash(root), Math.max(0L, MIN_SHOW_MS - elapsed));
    }

    private void dismissSplash(ViewGroup root) {
        if (dismissing || splash == null || isFinishing() || isDestroyed()) return;
        dismissing = true;
        final ImageView view = splash;
        view.animate()
            .alpha(0f)
            .setDuration(fadeMs)
            .withEndAction(() -> {
                root.removeView(view);
                splash = null;
            })
            .start();
    }
}
