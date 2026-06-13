# MiniUptime

Node.js와 SQLite로 만든 작은 사이트 감시 대시보드입니다. 첫 실행 시 SQLite DB와 기본 감시 대상 `https://zerocho.com`, `https://nodebird.com`이 자동 생성됩니다.

## 기능

- URL별 현재 상태, 마지막 HTTP status code, 응답 시간, 마지막 체크 시간 표시
- 전체 수동 체크 버튼
- 체크마다 `checks` 테이블에 기록 저장
- 최근 30개 체크 기록을 초록/빨강/노랑 막대로 표시
- 정상 응답: 초록색
- 장애 또는 타임아웃: 빨간색
- 응답 시간 1000ms 이상: 노란색
- `up -> down` 전환 시 장애 알림 로그 저장
- `down -> up` 전환 시 복구 알림 로그 저장

## 요구 사항

- Node.js 25 이상
- 별도 API 키나 토큰 없음

이 프로젝트는 Node 내장 `node:sqlite`를 사용합니다. 현재 Node에서 SQLite 경고가 출력될 수 있습니다.

## 로컬 실행

```bash
npm test
npm start
```

브라우저에서 `http://localhost:3000`을 엽니다.

수동 체크만 CLI로 실행할 수도 있습니다.

```bash
npm run check
```

## 환경 변수

| 이름 | 기본값 | 설명 |
| --- | --- | --- |
| `PORT` | `3000` | HTTP 서버 포트 |
| `DB_PATH` | `data/miniuptime.sqlite` | SQLite DB 파일 경로 |
| `CHECK_INTERVAL_SECONDS` | `60` | 자동 체크 주기 |
| `CHECK_TIMEOUT_MS` | `5000` | URL 체크 타임아웃 |

예시:

```bash
PORT=8080 DB_PATH=/var/lib/miniuptime/miniuptime.sqlite npm start
```

PowerShell:

```powershell
$env:PORT = "8080"
$env:DB_PATH = "C:\data\miniuptime.sqlite"
npm start
```

## VPS 배포 예시

1. Node.js 25 이상을 설치합니다.
2. 서버에 코드를 복사하거나 Git으로 받습니다.
3. 앱 전용 데이터 디렉터리를 만듭니다.

```bash
sudo mkdir -p /var/lib/miniuptime
sudo chown "$USER":"$USER" /var/lib/miniuptime
```

4. systemd 서비스를 만듭니다.

```ini
[Unit]
Description=MiniUptime
After=network-online.target
Wants=network-online.target

[Service]
WorkingDirectory=/opt/miniuptime
ExecStart=/usr/bin/node src/server.js
Restart=always
RestartSec=5
Environment=NODE_ENV=production
Environment=PORT=3000
Environment=DB_PATH=/var/lib/miniuptime/miniuptime.sqlite
Environment=CHECK_INTERVAL_SECONDS=60
Environment=CHECK_TIMEOUT_MS=5000

[Install]
WantedBy=multi-user.target
```

5. 서비스를 활성화합니다.

```bash
sudo systemctl daemon-reload
sudo systemctl enable --now miniuptime
sudo systemctl status miniuptime
```

6. 외부 공개가 필요하면 Nginx나 Caddy에서 `http://127.0.0.1:3000`으로 reverse proxy를 설정합니다.
