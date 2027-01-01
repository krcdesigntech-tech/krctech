# App Store 심사 메모 (초안 — KRC 글로벌 제출본을 바탕으로)

App Store Connect → 심사 제출할 버전 → **App Review Information → Notes** 에 아래 영문을 붙인다.
Sign-In Information 에는 심사용 구글 계정(루트 `.env` 의 `Google_test_ID` / `Google_test_PW`)을 넣는다.
화면 녹화(실기기, 로그인 → AI 질문 → 실무요령 → 기술사노트 → 계정 삭제)를 첨부한다.
**심사가 끝날 때까지 심사용 계정을 지우지 않는다.** (녹화에서 계정을 지웠다면 다시 승인해 둔다)

```
1. PURPOSE AND AUDIENCE
Nonggong Note is an internal work app for employees of Korea Rural Community Corporation (KRC), a Korean government-owned public corporation. It is not intended for the general public.
Staff use it to look up laws, KRC survey-and-design guidelines, facility specifications and professional-engineer study notes for agricultural civil engineering work, and to ask an AI assistant that answers from those sources and shows the sources it used.

2. HOW TO ACCESS
- Tap "Google로 로그인" (Sign in with Google) and use the demo account in the Sign-In Information fields. It is pre-approved, so no employee verification is needed.
- New accounts cannot use the app until they pass KRC employee verification (employee number checked against the HR roster plus a one-time code sent to the company email). Google is only the sign-in step; access requires an existing KRC employee identity. For this reason Sign in with Apple is not offered (Guideline 4.8 exception for apps that require an organization's own account).
- Bottom tabs: AI 질문 (AI assistant), 실무요령 (Guidelines), 기술사노트 (Study notes), 더보기 (More: my projects, documents, question history, account).
- Account deletion: 더보기 (More) > scroll to the bottom > "계정 삭제" (Delete account) > type 삭제 > confirm. Accounts that have not completed verification can delete from the verification screen.
- The interface is in Korean. No in-app purchases or paid content.

3. AI-GENERATED CONTENT
The AI assistant answers only from the organization's reference material and shows the sources under each answer. Users can rate an answer (helpful / inaccurate / not enough sources). There is no user-to-user content.

4. EXTERNAL SERVICES
- Vercel: hosts the web app and API (the app is a Capacitor shell that loads https://krctech.vercel.app)
- Supabase: authentication (Google sign-in), PostgreSQL database, file storage
- Google Sign-In: identity provider
- Cloudflare R2: storage for documents uploaded by users
- Anthropic Claude API: AI assistant
- Gmail SMTP: one-time verification codes to company email
- Public data: Korea Ministry of Government Legislation open API (laws), data.go.kr (facility specifications)

5. REGIONAL DIFFERENCES
The app works the same in all regions. Content is in Korean.

6. REGULATED INDUSTRY / THIRD-PARTY MATERIAL
The app provides no financial, medical or other regulated services. Laws are public information. The developer is a KRC employee building this app for KRC's internal use.
```

## 반려에 대비

- 4.8 (Sign in with Apple): 로그인 방법이 Google 하나뿐이라 지적될 수 있다. Supabase 에 Apple 제공자를 켜고 로그인 화면에 버튼을 넣으면 된다(웹 배포만, 앱 재빌드 없음).
- 4.2 (최소 기능 — 웹사이트를 감싼 앱): 앱 전용 동작(시스템 브라우저 로그인, 공유창 저장, 생체인증 잠금, 푸시)을 메모에 적는다. 생체인증 잠금·푸시를 연결한 뒤 제출하는 편이 안전하다.
- 개인 개발자 계정으로 'KRC' 이름을 쓰면 공사의 확인서(영문 한 장)를 요구할 수 있다.

## 제출 진행 상황 (2026-12-02)

### iOS — App Store Connect (앱 ID 6841788829, 번들 `kr.or.ekr.krctech`)
끝낸 것: 앱 등록, 빌드 1.0.0(1) 업로드·연결, 설명·키워드·지원 URL·저작권, iPhone·iPad 화면 캡처 각 5장,
카테고리(비즈니스/참고), 부제, 연령 등급(4+), 개인정보 처리방침 URL·수집 데이터 신고(게시됨),
가격(무료), 판매 지역(대한민국만 — 전 세계로 두면 중국 본토 AI 서비스 신고가 필요하다),
심사 연락처·메모·심사용 계정 이름.

심사 제출 완료(2026-12-02): 콘텐츠 권한 = "타사 콘텐츠 포함, 필요한 권한 보유"(본인 확인), 출시 방식 = 수동 출시.
TestFlight: 내부 그룹 "내부 테스트"에 계정 소유자를 테스터로 넣었다(빌드 1.0.0(1) 자동 배포).
Unlisted 배포는 신청하지 않기로 함(2026-12-02 결정 — KRC 글로벌처럼 일반 공개, 본인확인으로 직원만 이용). 심사 메모에서 Unlisted 문장을 뺌.
남은 것: 심사 통과 뒤 버전 화면에서 수동 출시.

### Android — Play Console (개발자 계정 CHKOMI, 패키지 `kr.or.ekr.krctech`, 앱 id 4972730628305991733)
끝낸 것(2026-12-02):
- 앱 콘텐츠 선언 전부: 개인정보처리방침 URL, 로그인 세부정보(심사용 계정 이름·안내문), 광고 없음, 콘텐츠 등급(IARC, 온라인 콘텐츠만 '예'),
  타겟층 만 18세 이상, 데이터 보안(이름·이메일·사용자 ID·파일 및 문서·기타 사용자 제작 콘텐츠 수집, 공유 없음, 전송 암호화,
  계정 삭제 URL `/privacy#delete`), 광고 ID 미사용, 정부 앱 아님, 금융·건강 기능 없음, 판매자 상태 미적용(KRC 글로벌과 동일).
- 스토어 등록정보: 설명, 아이콘 512, 그래픽 이미지 1024×500, 휴대전화 스크린샷 5장(9:16 로 여백 추가), 카테고리 비즈니스, 연락처 메일.
  원본은 `~/Desktop/농공노트_스토어/play/`.
- 내부 테스트: 1 (1.0.0) 출시됨, 테스터 목록 "KRC 직원"(26명).
- 비공개 테스트(Alpha): 국가 대한민국, 테스터 "KRC 직원", 1 (1.0.0) 버전 초안 저장 — 게시 개요에서 제출 대기.

- 심사 제출 완료(2026-12-02): 로그인 세부정보 비밀번호는 본인이 입력, 게시 개요에서 변경사항 15개를 검토로 전송("검토 중인 변경사항").

남은 것:
1. 검토 통과(보통 7일 이내) 뒤 비공개 테스트 참여 링크를 "KRC 직원" 테스터에게 공유.
2. 12명 이상 참여·14일 유지 뒤 프로덕션 액세스 신청.

화면 캡처 원본: `~/Desktop/농공노트_스토어/screenshots/` (심사용 계정으로 만든 실제 화면).

## 1.0.3 (빌드 5) — 2026-12-14, 첫 로딩 화면

- 바뀐 것: 시작 화면 그림과 같은 디자인의 웹 로딩 화면(진행 막대)이 이어받고, 첫 화면이 준비되면 사라진다.
  앱은 그 신호(`__krcBootOverlay`)를 받으면 네이티브 스플래시를 바로 걷는다(MainActivity·SceneDelegate).
- Android: 비공개 테스트(Alpha)에 5 (1.0.3) 업로드, 게시 개요에서 검토로 전송("검토 중인 변경사항"). AAB `~/Desktop/농공노트_스토어/nonggongnote-1.0.3-5.aab`.
- iOS: 1.0.3 (5) 업로드(xcodebuild) → 버전 1.0.3 만들고 빌드 5 연결, 새로운 기능 문구 입력 → 심사 제출("심사 대기 중").
  출시 방식은 기존 설정 그대로 "자동으로 버전 출시"(통과하면 바로 출시, 모든 사용자에게 즉시).

## 1.0.4 (빌드 6) — 2026-12-21, iPad 멀티태스킹 및 가로·세로 전 방향 지원

- 바뀐 것:
  - iOS 네이티브: `LaunchScreen.storyboard` 4면 Auto Layout 고정, `UIRequiresFullScreen = false`(iPad Split View · Slide Over · Stage Manager 지원), iPhone 3방향·iPad 4방향 회전 고정(`apply-native-config.mjs`), `SceneDelegate` 적응형 바탕색 및 스와이프 뒤로가기 지원.
  - 웹 UI: iPad·데스크톱 접이식 사이드바(`DashboardShell` · `Sidebar`, `⌘\`), 전역 좌·우·하 safe-area 및 `100dvh` 반영, 기술사노트 `lg(1024px)` 2단 목차 분할, 실무요령·농공AI·3급TEST 가로 레이아웃 최적화.
- iOS: 1.0.4 (6) 아카이브 및 업로드(`xcodebuild -exportArchive`) → 버전 1.0.4 생성·빌드 6 연결·새로운 기능 입력 → 심사 제출 완료("심사 대기 중", 자동으로 버전 출시 · 모든 사용자에게 즉시).
- Android: 2027-01-01 에 iPhone 과 버전 번호를 맞춰 1.0.4 (versionCode 6)을 올렸다. 그때까지 Play 는 내부 테스트 1 (1.0.0), 비공개 테스트 5 (1.0.3)이었다.
  - 바뀐 것은 `android/app/build.gradle` 의 버전 번호뿐이다(1.0.4 의 네이티브 변경은 iOS 쪽이고, 웹 화면은 앱이 사이트를 띄우므로 이미 반영돼 있다).
  - 빌드: `npm run sync` → `./gradlew bundleRelease assembleRelease`. 앞 번들과 같은 업로드 키로 서명됐고(인증서 지문 같음), 패키지 `kr.or.ekr.krctech`, 최소 SDK 24, 타겟 36, 권한은 앞 버전과 같다. 기기에서 돌려 보지는 않았다. AAB `~/Desktop/농공노트_스토어/nonggongnote-1.0.4-6.aab`.
  - 내부 테스트: 17:11 에 6 (1.0.4) 출시("내부 테스터에게 제공됨"). 경고는 가독화 파일 없음 하나뿐이다.
  - 비공개 테스트(Alpha): 같은 번들을 라이브러리에서 넣어 17:13 에 게시 개요에서 검토로 보냈다(변경사항 1개, 출시율 100%). 통과할 때까지 테스터에게는 5 (1.0.3)이 보인다.
  - 출시 노트(두 트랙 같음): "iPhone 앱과 버전 번호를 맞췄습니다(1.0.4). 화면과 기능은 앞 버전과 같습니다."
  - 건드리지 않은 것: 프로덕션 트랙, 스토어 등록정보, 테스터 목록, 국가, iOS.
