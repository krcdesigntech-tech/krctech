# 농공노트 모바일 앱 (iOS · Android)

앱은 운영 사이트 `https://krctech.vercel.app` 를 그대로 띄우는 껍데기다(Capacitor 8).
KRC 글로벌(`krcglobal/mobile`)·댐적지AI(`DAMsas/mobile`)와 같은 방식이다.
화면을 고치면 웹 배포만으로 앱에도 반영된다. **스토어에 다시 올려야 하는 때**는
플러그인·권한·아이콘·앱 설정(`capacitor.config.ts`, `ios/`, `android/`)을 바꿀 때뿐이다.

| 위치 | 내용 |
|---|---|
| `app.config.json` | 앱 ID `kr.or.ekr.krctech`, 이름 `농공노트`, 띄울 주소. **앱 ID 는 스토어에 한 번 올리면 바꿀 수 없다** |
| `capacitor.config.ts` | Capacitor 설정(허용 도메인, 상태바, 시작 화면) |
| `www/offline.html` | 서버에 연결되지 않을 때 화면 |
| `scripts/apply-native-config.mjs` | `cap sync` 뒤 네이티브 설정 맞춤(로그인 복귀 URL scheme, Face ID 문구 등) |
| `scripts/render-assets.mjs` | 아이콘·시작 화면 원본 생성 → `npm run assets` |
| `../src/lib/native/bridge.ts` | 앱 안에서만 켜지는 코드 — 구글 로그인, 외부 링크, 파일 공유 |
| `../src/components/native/NativeRuntime.tsx` | 앱 전용 동작(뒤로가기 버튼, 확대 방지, 링크 처리) |
| `store/` | 스토어 등록 문구·심사 메모·체크리스트 |

## 빌드

```bash
cd mobile
npm install                 # 처음 한 번
npm run sync                # 플러그인·설정을 ios/android 에 반영
npm run open:ios            # Xcode 열기 → Signing & Capabilities 에서 팀 선택
npm run open:android        # Android Studio 열기
```

- Android 는 **JDK 21** 이 필요하다:
  `export JAVA_HOME=/opt/homebrew/opt/openjdk@21/libexec/openjdk.jdk/Contents/Home`
  `export ANDROID_HOME=$HOME/Library/Android/sdk`
- 명령줄 확인 빌드:
  - iOS 시뮬레이터: `cd ios/App && xcodebuild -project App.xcodeproj -scheme App -sdk iphonesimulator -destination 'generic/platform=iOS Simulator' CODE_SIGNING_ALLOWED=NO build`
  - Android: `cd android && ./gradlew assembleDebug`
- 개발 중 로컬 서버를 띄우려면: `CAP_SERVER_URL=http://192.168.x.x:3000 npm run ios`
  (이때만 http 와 웹뷰 디버깅이 켜진다)

## 앱 기능

| 기능 | 동작 |
|---|---|
| 구글 로그인 | 시스템 브라우저로 열고 `kr.or.ekr.krctech://auth-callback` 으로 복귀(PKCE). Supabase Redirect URLs 에 이 주소가 등록돼 있어야 한다(2026-12-02 등록함) |
| 본인확인 | 웹과 같다(사번 + 회사 메일 코드). 처음 로그인한 계정은 본인확인 화면으로 간다 |
| 외부 링크 | 법제처 원문 등 바깥 주소는 시스템 브라우저로 |
| 파일 저장·공유 | 내보내기(CSV 등)는 공유창으로(파일 앱 저장·메신저·메일) |
| 뒤로가기(Android) | 앞 화면이 있으면 뒤로, 없으면 앱 종료 |
| 계정 삭제 | 더보기 맨 아래 '계정 삭제'(본인확인 전에는 본인확인 화면 아래) — 스토어 요건 |

아직 없는 것: 푸시 알림, 생체인증 잠금(플러그인은 들어 있고 화면 연결 전).

## 출시 전에 사람이 할 일

1. **Apple Developer** — App ID `kr.or.ekr.krctech` 등록, App Store Connect 에 앱 만들기.
2. **Google Play Console** — 앱 만들기(패키지 `kr.or.ekr.krctech`), 업로드 키 만들기
   (`android/keystore.properties` + `.jks`, 둘 다 git 밖에 두고 비밀번호 관리자에 백업).
3. **심사용 계정** — 루트 `.env` 의 `Google_test_ID` 계정은 본인확인 없이 쓸 수 있게 미리 승인해 두었다.
   심사가 끝날 때까지 이 계정을 지우지 않는다. 2단계 인증은 꺼 둔다.
4. `store/` 의 문구로 스토어 등록 정보와 심사 메모를 채운다. 화면 캡처·화면 녹화를 준비한다.
5. iOS 는 심사 통과 뒤 버전 화면에서 수동 출시한다. Unlisted 배포는 하지 않는다(일반 공개, 본인확인으로 직원만 이용).

올릴 때마다 iOS 는 `CURRENT_PROJECT_VERSION`, Android 는 `versionCode` 를 1씩 올린다.
