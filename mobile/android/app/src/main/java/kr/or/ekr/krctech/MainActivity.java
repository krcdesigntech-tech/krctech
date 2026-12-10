package kr.or.ekr.krctech;

import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.view.ViewGroup;
import android.widget.FrameLayout;
import android.widget.ImageView;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        if (savedInstanceState == null) {
            showFullSplashOverlay();
        }
    }

    /**
     * Android 12+ 기본 OS 스플래시는 중앙 아이콘만 표시하고 풀스크린 이미지를 무시한다.
     * iOS 와 100% 동일한 풀스크린 스플래시(@drawable/splash, 라이트·다크 자동 선택)를
     * 액티비티 시작 직후 1.2초간 표시한 뒤 부드럽게 페이드아웃한다.
     */
    private void showFullSplashOverlay() {
        ViewGroup root = findViewById(android.R.id.content);
        if (root == null) return;

        ImageView splash = new ImageView(this);
        splash.setImageResource(R.drawable.splash);
        splash.setScaleType(ImageView.ScaleType.CENTER_CROP);
        splash.setClickable(true);
        splash.setFocusable(true);
        splash.setElevation(1000f);

        FrameLayout.LayoutParams lp = new FrameLayout.LayoutParams(
            ViewGroup.LayoutParams.MATCH_PARENT,
            ViewGroup.LayoutParams.MATCH_PARENT
        );
        root.addView(splash, lp);

        new Handler(Looper.getMainLooper()).postDelayed(() -> {
            if (isFinishing() || isDestroyed()) return;
            splash
                .animate()
                .alpha(0f)
                .setDuration(300L)
                .withEndAction(() -> root.removeView(splash))
                .start();
        }, 1200L);
    }
}
