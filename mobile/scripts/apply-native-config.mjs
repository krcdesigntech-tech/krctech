/**
 * `cap sync` 뒤에 네이티브 설정을 맞춘다(여러 번 돌려도 같은 결과).
 *
 * iOS  Info.plist : 구글 로그인 복귀용 URL scheme, Face ID 사용 문구, 암호화 수출 신고 면제,
 *                   표시 언어(한국어), 파일 공유로 저장할 때의 사진 보관함 문구
 * Android Manifest: 구글 로그인 복귀용 intent-filter (scheme://auth-callback)
 */
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const app = JSON.parse(readFileSync(join(root, 'app.config.json'), 'utf8'));
const SCHEME = app.appId; // 예: kr.or.ekr.krctech://auth-callback

// ── iOS ────────────────────────────────────────────────────────────────────
const plistPath = join(root, 'ios/App/App/Info.plist');
if (existsSync(plistPath)) {
  let plist = readFileSync(plistPath, 'utf8');
  const setKey = (key, valueXml) => {
    const re = new RegExp(`\\t<key>${key}</key>\\n\\t(?:<(string|true|false)\\s*/?>(?:[^<]*</\\1>)?|<array>[\\s\\S]*?\\n\\t</array>|<dict>[\\s\\S]*?\\n\\t</dict>)\\n`);
    const block = `\t<key>${key}</key>\n\t${valueXml}\n`;
    plist = re.test(plist) ? plist.replace(re, block) : plist.replace(/<\/dict>\s*<\/plist>\s*$/, `${block}</dict>\n</plist>\n`);
  };
  setKey(
    'CFBundleURLTypes',
    `<array>\n\t\t<dict>\n\t\t\t<key>CFBundleURLName</key>\n\t\t\t<string>${app.appId}</string>\n\t\t\t<key>CFBundleURLSchemes</key>\n\t\t\t<array>\n\t\t\t\t<string>${SCHEME}</string>\n\t\t\t</array>\n\t\t</dict>\n\t</array>`
  );
  setKey('NSFaceIDUsageDescription', '<string>앱 잠금을 풀 때 Face ID를 사용합니다.</string>');
  setKey('NSPhotoLibraryAddUsageDescription', '<string>내려받은 그림을 사진 보관함에 저장할 때 사용합니다.</string>');
  // 표준 암호화(HTTPS)만 쓴다 — 올릴 때마다 묻는 수출 규정 질문을 건너뛴다.
  setKey('ITSAppUsesNonExemptEncryption', '<false/>');
  setKey('CFBundleDevelopmentRegion', '<string>ko</string>');
  // iPhone 가로·세로 및 iPad 전 방향 + Split View / Slide Over / Stage Manager 멀티태스킹 지원
  setKey('UIRequiresFullScreen', '<false/>');
  setKey(
    'UISupportedInterfaceOrientations',
    `<array>\n\t\t<string>UIInterfaceOrientationPortrait</string>\n\t\t<string>UIInterfaceOrientationLandscapeLeft</string>\n\t\t<string>UIInterfaceOrientationLandscapeRight</string>\n\t</array>`
  );
  setKey(
    'UISupportedInterfaceOrientations~ipad',
    `<array>\n\t\t<string>UIInterfaceOrientationPortrait</string>\n\t\t<string>UIInterfaceOrientationPortraitUpsideDown</string>\n\t\t<string>UIInterfaceOrientationLandscapeLeft</string>\n\t\t<string>UIInterfaceOrientationLandscapeRight</string>\n\t</array>`
  );
  writeFileSync(plistPath, plist);
  console.log('iOS Info.plist 설정 완료');
}

// ── Android ────────────────────────────────────────────────────────────────
const manifestPath = join(root, 'android/app/src/main/AndroidManifest.xml');
if (existsSync(manifestPath)) {
  let xml = readFileSync(manifestPath, 'utf8');
  const marker = '<!-- auth-callback -->';
  const filter = `            ${marker}
            <!-- 구글 로그인 뒤 앱으로 복귀: ${SCHEME}://auth-callback -->
            <intent-filter>
                <action android:name="android.intent.action.VIEW" />
                <category android:name="android.intent.category.DEFAULT" />
                <category android:name="android.intent.category.BROWSABLE" />
                <data android:scheme="${SCHEME}" android:host="auth-callback" />
            </intent-filter>
`;
  if (xml.includes(marker)) {
    xml = xml.replace(new RegExp(`\\s*${marker}[\\s\\S]*?</intent-filter>\\n`), `\n${filter}`);
  } else {
    // 첫 번째 <activity> (MainActivity) 의 닫는 태그 앞에 넣는다.
    xml = xml.replace(/(\n\s*<\/activity>)/, `\n${filter.replace(/\n$/, '')}$1`);
  }
  writeFileSync(manifestPath, xml);
  console.log('Android Manifest 설정 완료');
}
