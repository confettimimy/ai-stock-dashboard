# 🤖 AI 대표주 대시보드

엔비디아·SK하이닉스 등 **AI 대표주 12종목**의 시세와 관련 뉴스를 한 화면에서 보는 대시보드입니다.
GitHub Pages로 서비스되고, GitHub Actions가 **2시간마다 자동으로 시세와 뉴스를 갱신**합니다.

## 🔗 바로가기

**https://confettimimy.github.io/ai-stock-dashboard/**

## 📈 수록 종목 (12)

| 섹터 | 종목 |
| --- | --- |
| AI 칩 | NVDA 엔비디아 · AMD · AVGO 브로드컴 · TSM TSMC |
| 클라우드·빅테크 | MSFT 마이크로소프트 · GOOGL 알파벳 · META 메타 · AMZN 아마존 |
| AI 소프트웨어 | PLTR 팔란티어 |
| 한국 반도체 | 000660.KS SK하이닉스 · 005930.KS 삼성전자 |
| ETF | QQQ 인베스코 QQQ |

## ✨ 기능

- **현재가 · 전일 종가 · 등락률** — 한국 시장 관례대로 상승은 빨강, 하락은 파랑
- **1개월 스파크라인** — 종목별 최근 한 달 흐름을 카드 안에서 바로 확인
- **섹터 탭 필터 · 종목 검색 · 등락률순 정렬**
- **최신 뉴스 10건** — Google News에서 `AI 반도체 주식`(한국어)과 `AI stocks NVIDIA Palantir`(영어)를 수집
- 모바일 우선 반응형, 다크 모드 자동 지원, 외부 라이브러리 없음

## 🔄 자동 갱신 방식

- `.github/workflows/update.yml`
  - `cron: "0 */2 * * 1-5"` — 평일 2시간마다
  - `workflow_dispatch` — 수동 실행
  - `scripts/**` 변경 push 시 — 수집 스크립트를 고치면 바로 반영
- 실행하면 `python3 scripts/fetch_ai_stocks.py`가
  1. Yahoo Finance 차트 API에서 1개월 일별 시세·현재가를 받아오고
  2. Google News RSS에서 AI 주식 뉴스를 모아
  3. `data/stocks.json`을 새로 씁니다.
- 바뀐 내용이 있으면 봇이 커밋·푸시하고, Pages 사이트에는 몇 분 안에 반영됩니다.

## 🗂 구조

```
index.html                 화면
style.css                  스타일
app.js                     필터·검색·정렬·스파크라인 렌더링
scripts/fetch_ai_stocks.py 시세·뉴스 수집 (Python 3 표준 라이브러리만 사용)
data/stocks.json           생성된 데이터 (자동 갱신)
.github/workflows/update.yml  자동 갱신 워크플로
```

## ⚠️ 참고

- 시세는 Yahoo Finance 기준이며 **최대 20분 지연**될 수 있습니다.
- 투자 판단의 근거로 쓰기에는 부족한 참고용 정보입니다. 투자 손익의 책임은 이용자에게 있습니다.
