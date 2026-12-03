# 📔 하루한장 일기

매일 자기 전에 몇 줄 + 사진을 남기는 일기장 앱 (설치형 웹앱, PWA).

주소: **https://seunghyo2415.github.io/haru-diary/**

## 기능
- **쓰기**: 기분·날씨, 제목, 줄 노트에 손글씨체, 사진 최대 10장, 저장하면 "참 잘했어요" 도장
- **일기장**: 달력(사진·기분 표시), 제목·내용 검색, 폴라로이드 사진 보기, 고치기/지우기
- n일 연속 기록, "1년 전 오늘", 새벽 4시 전엔 어제 일기로, 테마 5종·글씨체 4종, 오프라인 실행
- **백업**: 사진까지 담긴 `.json` 백업 파일 만들기/불러오기, 보기용 엑셀(CSV) 내보내기
- **친구** (서버 필요): 친구 코드로 신청/수락, 공개 범위(나만 / 친구 모두 / 골라서), 댓글,
  누가 언제 몇 번 봤는지, 새 일기·댓글·친구 신청 푸시 알림(친구별 받기/끄기)
- **일기 쓰기 알림** (서버 필요): 여러 개, 한 번·매일·매주(요일)·격주

## 저장 위치
- 일기는 기본적으로 **휴대폰 안(IndexedDB)** 에만 저장됩니다.
- 친구에게 공개한 일기만 서버(Supabase)에 올라갑니다.

## 폴더
| 경로 | 내용 |
|---|---|
| `app/` | 앱 전체 (`index.html` 한 장 + 서비스 워커 + 아이콘). 빌드 없음 |
| `supabase/1-setup.sql` | 서버 테이블·권한(RLS)·함수 |
| `supabase/2-schedule.sql` | 알림 서버를 1분마다 실행 |
| `supabase/functions/tick/` | 알림 서버 (Web Push, 알람) |
| `supabase/설정방법.md` | 서버 설정 단계별 안내 |
| `tests/` | DB 권한 시나리오, 푸시 암호화·알람 판정 테스트, 화면 테스트용 가짜 서버 |

## 서버 연결
`app/index.html` 스크립트 맨 위 `SB_URL`, `SB_KEY` 에 Supabase 프로젝트 주소와 anon(공개) 키를 넣으면 친구 기능이 켜집니다.
비어 있으면 친구 탭이 "준비 중"으로 보이고 나머지는 그대로 동작합니다.

## 개발
```bash
npm run serve        # http://localhost:8080
npm i && npm run test:push
PGHOST=/tmp PGUSER=postgres npm run test:db   # 로컬 PostgreSQL 필요
```

## 안드로이드 앱 (`mobile/`, Expo · React Native)
- 부동산 앱과 같은 방식의 **진짜 앱**입니다. 화면·기능은 웹과 같고, 일기 쓰기 알림은 서버 없이 휴대폰이 직접 울립니다.
- 빌드는 비공개 저장소 `haru-diary-android` 의 GitHub Actions 가 합니다 (서명 키 보관). 결과: 그 저장소 Releases 의 `haru-diary.apk`
- 앱 안 업데이트 (Expo 계정 없이 자체 구현):
  - `mobile/` 을 고쳐서 main 에 올리면 웹 배포가 새 앱 코드를 `…/haru-diary/ota/android/<네이티브 지문>/` 에 올리고,
    앱이 알아서 받아 둔 뒤 "다시 시작" 한 번(또는 다음 실행)으로 적용합니다. 재설치 필요 없음.
  - 새 코드가 두 번 연속 제대로 안 켜지면 앱이 이전 버전으로 자동 복구합니다 (`mobile/modules/haru-ota`).
  - 네이티브 패키지·앱 설정·아이콘을 바꾸면 지문이 바뀌어 옛 APK 에는 업데이트가 가지 않습니다.
    그때는 `android-version.txt` 와 `haru-diary-android/version.txt` 를 같은 숫자로 올려 새 APK 를 만들면 앱에 "앱 새 버전 받기"가 뜹니다.
- 웹에서 만든 백업 파일(.json)을 앱에서 그대로 불러올 수 있습니다.
- 개발: `cd mobile && npm i && npx expo start` · 타입 검사 `npx tsc --noEmit`

## 배포
`main` 에 올리면 GitHub Actions 가 `app/` 을 GitHub Pages 로 배포합니다.
> 무료 GitHub 계정은 **공개(Public) 저장소만** Pages 를 쓸 수 있어요.
> Settings → General → Danger Zone → Change visibility → Public, 그리고 Settings → Pages → Source: GitHub Actions.
