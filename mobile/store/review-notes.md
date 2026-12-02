# App Store 심사 메모 (초안 — KRC 글로벌 제출본을 바탕으로)

App Store Connect → 심사 제출할 버전 → **App Review Information → Notes** 에 아래 영문을 붙인다.
Sign-In Information 에는 심사용 구글 계정(루트 `.env` 의 `Google_test_ID` / `Google_test_PW`)을 넣는다.
화면 녹화(실기기, 로그인 → AI 질문 → 실무요령 → 기술사노트 → 계정 삭제)를 첨부한다.
**심사가 끝날 때까지 심사용 계정을 지우지 않는다.** (녹화에서 계정을 지웠다면 다시 승인해 둔다)

```
1. PURPOSE AND AUDIENCE
Nonggong Note is an internal work app for employees of Korea Rural Community Corporation (KRC), a Korean government-owned public corporation. It is not intended for the general public.
Staff use it to look up laws, KRC survey-and-design guidelines, facility specifications and professional-engineer study notes for agricultural civil engineering work, and to ask an AI assistant that answers from those sources and shows the sources it used.
Because it is for employees only, we are requesting Unlisted App Distribution for this app.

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

## Unlisted 배포 신청 (https://developer.apple.com/contact/request/unlisted-app/)

- Who is the app for: Employees of Korea Rural Community Corporation (KRC) only.
- Why unlisted: The app is an internal work tool. Every feature requires KRC employee verification, so it has no use for the general public.
- How users get the link: Distributed by the administrator through the organization's internal messenger and email.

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

남은 것(본인이 해야 함):
1. 버전 화면 → 앱 심사 정보 → **암호**: 심사용 구글 계정의 비밀번호 입력 후 저장.
2. 앱 정보 → **콘텐츠 권한**: 타사 콘텐츠(기술사 강의노트 등)를 쓸 권한이 있는지 본인이 답해야 한다.
3. 버전 화면 오른쪽 위 **심사에 추가** → 제출.
4. 통과 뒤 Unlisted 배포 신청(위 문구).

### Android — Play Console (개발자 계정 CHKOMI, 패키지 `kr.or.ekr.krctech`)
끝낸 것: 서명된 AAB(`~/Desktop/농공노트_스토어/nonggongnote-1.0.0-1.aab`), 업로드 키(`~/.krctech-keys/` — 비밀번호 관리자에 백업할 것).
남은 것: '앱 만들기' 화면의 선언 2개(개발자 프로그램 정책, 미국 수출법) 체크는 본인이 해야 한다.
그 뒤 스토어 등록정보·콘텐츠 등급·데이터 보안 양식·AAB 업로드(내부/비공개 테스트).
개인 개발자 계정이라 프로덕션 공개 전에 비공개 테스트(테스터 12명, 14일)가 필요하다.

화면 캡처 원본: `~/Desktop/농공노트_스토어/screenshots/` (심사용 계정으로 만든 실제 화면).
