import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { CapacitorConfig } from '@capacitor/cli';

/**
 * 농공노트 앱 설정
 *
 * 앱은 화면을 묶어 넣지 않고 운영 사이트(server.url)를 그대로 띄운다.
 *  - 화면을 고칠 때마다 스토어 심사를 다시 받지 않기 위해서다.
 *  - 앱 안에서만 필요한 일(구글 로그인, 외부 링크, 파일 공유, 생체인증 잠금)은
 *    사이트의 src/lib/native/bridge.ts 가 맡는다.
 *
 * 앱 식별 정보는 app.config.json 한 곳에서 관리한다(appId 는 스토어에 올리면 바꿀 수 없다).
 * 개발 중 로컬 서버로 띄우려면: CAP_SERVER_URL=http://192.168.x.x:3000 npx cap run ios
 */
const app = JSON.parse(readFileSync(join(__dirname, 'app.config.json'), 'utf8')) as {
  appId: string;
  appName: string;
  serverUrl: string;
  supabaseHost: string;
};

const SITE = (process.env.CAP_SERVER_URL || app.serverUrl).replace(/\/$/, '');
const isDev = !!process.env.CAP_SERVER_URL;
const BG = '#FAF9F5';

const config: CapacitorConfig = {
  appId: app.appId,
  appName: app.appName,
  webDir: 'www', // 연결이 안 될 때 보여 줄 offline.html 만 들어 있다
  backgroundColor: BG,
  server: {
    url: SITE,
    cleartext: isDev, // 출시 빌드는 https 만
    errorPath: 'offline.html',
    // 앱 안에서 열어도 되는 주소. 그 밖은 사이트의 bridge.ts 가 시스템 브라우저로 연다.
    allowNavigation: [new URL(SITE).host, app.supabaseHost],
  },
  ios: {
    contentInset: 'never', // 노치·홈 표시줄 여백은 CSS env(safe-area-inset-*) 로 처리
    backgroundColor: BG,
    webContentsDebuggingEnabled: isDev,
  },
  android: {
    backgroundColor: BG,
    allowMixedContent: false,
    webContentsDebuggingEnabled: isDev,
  },
  plugins: {
    // Android 12+ 기본 OS 스플래시(노트 아이콘만 표시)는 즉시 넘기고,
    // MainActivity.java(Android) · SceneDelegate.swift(iOS) 에서 동일한 풀스크린 스플래시를 1.2초간 표시한다.
    SplashScreen: {
      launchShowDuration: 0,
      backgroundColor: BG,
      showSpinner: false,
      androidScaleType: 'CENTER_CROP',
    },
    // 안드로이드 상태바·내비게이션바: 밝은 화면에 맞춘 어두운 아이콘, 안전 영역 값은 CSS env() 로 전달
    SystemBars: {
      insetsHandling: 'css',
      style: 'LIGHT',
      initialViewportFitValueHint: 'cover',
    },
    StatusBar: {
      style: 'LIGHT', // 밝은 배경 위 어두운 글자
      backgroundColor: BG,
    },
  },
};

export default config;
