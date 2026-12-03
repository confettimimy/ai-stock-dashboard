#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""AI 대표주 실시간 시세·뉴스 수집 스크립트.

- Yahoo Finance 차트 API에서 종목별 1개월 일별 시세 + 현재가를 가져온다.
- Google News RSS에서 AI 반도체/AI 주식 관련 최신 뉴스를 가져온다.
- 결과를 data/stocks.json 으로 저장한다. (표준 라이브러리만 사용)

GitHub Actions(.github/workflows/update.yml)에서 2시간마다 실행된다.
"""

from __future__ import annotations

import json
import os
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET
from datetime import datetime, timedelta, timezone

KST = timezone(timedelta(hours=9))

BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT_PATH = os.path.join(BASE_DIR, "data", "stocks.json")

CHART_URL = (
    "https://query1.finance.yahoo.com/v8/finance/chart/{symbol}"
    "?range=1mo&interval=1d&includePrePost=false&events=div%2Csplit"
)

HEADERS = {
    "User-Agent": (
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
        "(KHTML, like Gecko) Chrome/120.0 Safari/537.36"
    ),
    "Accept": "application/json, text/plain, */*",
    "Accept-Language": "ko-KR,ko;q=0.9,en;q=0.8",
}

# (심볼, 한글명, 영문명, 섹터 태그)
STOCKS = [
    ("NVDA", "엔비디아", "NVIDIA Corp.", "AI 칩"),
    ("MSFT", "마이크로소프트", "Microsoft Corp.", "클라우드·빅테크"),
    ("GOOGL", "알파벳(구글)", "Alphabet Inc.", "클라우드·빅테크"),
    ("META", "메타", "Meta Platforms", "클라우드·빅테크"),
    ("AMZN", "아마존", "Amazon.com", "클라우드·빅테크"),
    ("PLTR", "팔란티어", "Palantir Technologies", "AI 소프트웨어"),
    ("AMD", "AMD", "Advanced Micro Devices", "AI 칩"),
    ("AVGO", "브로드컴", "Broadcom Inc.", "AI 칩"),
    ("TSM", "TSMC", "Taiwan Semiconductor", "AI 칩"),
    ("QQQ", "인베스코 QQQ", "Invesco QQQ Trust", "ETF"),
    ("000660.KS", "SK하이닉스", "SK hynix", "한국 반도체"),
    ("005930.KS", "삼성전자", "Samsung Electronics", "한국 반도체"),
]

NEWS_QUERIES = [
    ("AI 반도체 주식", {"hl": "ko", "gl": "KR", "ceid": "KR:ko"}),
    ("AI stocks NVIDIA Palantir", {"hl": "en-US", "gl": "US", "ceid": "US:en"}),
]
NEWS_LIMIT = 10


def http_get(url: str, retries: int = 2, timeout: int = 20) -> bytes:
    last_err = None
    for attempt in range(retries + 1):
        try:
            req = urllib.request.Request(url, headers=HEADERS)
            with urllib.request.urlopen(req, timeout=timeout) as resp:
                return resp.read()
        except (urllib.error.URLError, urllib.error.HTTPError, TimeoutError, OSError) as exc:
            last_err = exc
            if attempt < retries:
                time.sleep(1.5 * (attempt + 1))
    raise last_err  # type: ignore[misc]


def to_float(value):
    try:
        if value is None:
            return None
        return float(value)
    except (TypeError, ValueError):
        return None


def fetch_stock(symbol: str, name_ko: str, name_en: str, sector: str) -> dict:
    """Yahoo Finance 차트 API에서 한 종목의 시세를 가져온다."""
    url = CHART_URL.format(symbol=urllib.parse.quote(symbol))
    payload = json.loads(http_get(url).decode("utf-8", "replace"))

    chart = payload.get("chart") or {}
    if chart.get("error"):
        raise RuntimeError(f"Yahoo error: {chart['error']}")
    result = (chart.get("result") or [None])[0]
    if not result:
        raise RuntimeError("empty chart result")

    meta = result.get("meta") or {}
    closes_raw = (((result.get("indicators") or {}).get("quote") or [{}])[0] or {}).get("close") or []
    closes = [round(c, 4) for c in (to_float(x) for x in closes_raw) if c is not None]

    price = to_float(meta.get("regularMarketPrice"))
    if price is None and closes:
        price = closes[-1]

    prev_close = None
    if len(closes) >= 2:
        # 마지막 일봉 종가가 현재가와 같으면 그 전날 종가를 전일 종가로 쓴다.
        if price is not None and abs(closes[-1] - price) < 1e-4:
            prev_close = closes[-2]
        else:
            prev_close = closes[-1]
    elif closes:
        prev_close = to_float(meta.get("chartPreviousClose")) or closes[-1]

    change = change_pct = None
    if price is not None and prev_close:
        change = round(price - prev_close, 4)
        change_pct = round((price - prev_close) / prev_close * 100, 2)

    currency = meta.get("currency") or ("KRW" if symbol.endswith(".KS") else "USD")

    market_time = None
    if meta.get("regularMarketTime"):
        try:
            market_time = (
                datetime.fromtimestamp(int(meta["regularMarketTime"]), tz=KST)
                .strftime("%Y-%m-%d %H:%M")
            )
        except (ValueError, OSError, OverflowError):
            market_time = None

    return {
        "symbol": symbol,
        "name_ko": name_ko,
        "name_en": meta.get("longName") or meta.get("shortName") or name_en,
        "sector": sector,
        "currency": currency,
        "price": round(price, 4) if price is not None else None,
        "prev_close": round(prev_close, 4) if prev_close is not None else None,
        "change": change,
        "change_pct": change_pct,
        "spark": closes[-23:],
        "market_time": market_time,
        "day_high": to_float(meta.get("regularMarketDayHigh")),
        "day_low": to_float(meta.get("regularMarketDayLow")),
        "week52_high": to_float(meta.get("fiftyTwoWeekHigh")),
        "week52_low": to_float(meta.get("fiftyTwoWeekLow")),
        "yahoo_url": f"https://finance.yahoo.com/quote/{urllib.parse.quote(symbol)}",
    }


def parse_rss_date(text: str) -> str:
    """RFC 822 pubDate -> ISO 8601 (KST)."""
    if not text:
        return ""
    raw = text.strip()
    for fmt in ("%a, %d %b %Y %H:%M:%S %Z", "%a, %d %b %Y %H:%M:%S %z"):
        try:
            dt = datetime.strptime(raw, fmt)
            if dt.tzinfo is None:
                dt = dt.replace(tzinfo=timezone.utc)
            return dt.astimezone(KST).isoformat()
        except ValueError:
            continue
    return raw


def fetch_news() -> list:
    """Google News RSS에서 AI 주식 관련 뉴스를 모은다."""
    items = []
    seen = set()
    for query, params in NEWS_QUERIES:
        url = (
            "https://news.google.com/rss/search?q="
            + urllib.parse.quote(query)
            + "&"
            + urllib.parse.urlencode(params)
        )
        try:
            root = ET.fromstring(http_get(url))
        except (urllib.error.URLError, ET.ParseError, OSError) as exc:
            print(f"[warn] news fetch failed for '{query}': {exc}", file=sys.stderr)
            continue

        for item in root.iter("item"):
            title = (item.findtext("title") or "").strip()
            link = (item.findtext("link") or "").strip()
            if not title or not link:
                continue
            source_el = item.find("source")
            source = ""
            if source_el is not None:
                source = (source_el.text or "").strip()
            if not source and " - " in title:
                source = title.rsplit(" - ", 1)[-1].strip()
            # 구글뉴스 제목은 "제목 - 언론사" 형태라 끝의 언론사명을 떼어낸다.
            if source and title.endswith(" - " + source):
                title = title[: -(len(source) + 3)].strip()
            key = title.lower()
            if key in seen:
                continue
            seen.add(key)
            items.append(
                {
                    "title": title,
                    "source": source,
                    "pub_date": parse_rss_date(item.findtext("pubDate") or ""),
                    "link": link,
                    "query": query,
                }
            )

    def sort_key(news):
        return news.get("pub_date") or ""

    items.sort(key=sort_key, reverse=True)
    return items[:NEWS_LIMIT]


def main() -> int:
    stocks = []
    errors = []
    for symbol, name_ko, name_en, sector in STOCKS:
        try:
            stocks.append(fetch_stock(symbol, name_ko, name_en, sector))
            print(f"[ok] {symbol} ({name_ko})")
        except Exception as exc:  # noqa: BLE001 - 한 종목 실패가 전체를 막지 않도록
            errors.append({"symbol": symbol, "error": str(exc)})
            print(f"[fail] {symbol}: {exc}", file=sys.stderr)

    news = fetch_news()

    now = datetime.now(tz=KST)
    data = {
        "updated_at": now.strftime("%Y-%m-%d %H:%M"),
        "updated_at_iso": now.isoformat(),
        "market_note": "미국장 종가·한국장 종가 기준 (Yahoo Finance, 최대 20분 지연)",
        "count": len(stocks),
        "stocks": stocks,
        "news": news,
        "news_count": len(news),
        "errors": errors,
    }

    os.makedirs(os.path.dirname(OUT_PATH), exist_ok=True)
    with open(OUT_PATH, "w", encoding="utf-8") as fh:
        json.dump(data, fh, ensure_ascii=False, indent=2)
        fh.write("\n")

    print(f"[done] {len(stocks)}/{len(STOCKS)} stocks, {len(news)} news -> {OUT_PATH}")
    # 전 종목이 실패하면 워크플로가 실패하도록 한다. 일부만 실패하면 기존 데이터를 유지한다.
    return 0 if stocks else 1


if __name__ == "__main__":
    sys.exit(main())
