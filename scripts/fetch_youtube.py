#!/usr/bin/env python3
"""
fetch_youtube.py — YouTube channel fetcher for @SageSedivecmusic

Runs daily via GitHub Actions (alongside fetch_posts.py).

Reads the channel's public RSS feed (no API key required), keeps only
regular videos (Shorts are skipped), and writes music/songs/youtube.json.
Thumbnails are served directly from YouTube's image CDN.

Note: YouTube's RSS feed returns the 15 most recent uploads.
"""

import json
import sys
import time
import urllib.error
import urllib.request
import xml.etree.ElementTree as ET
from datetime import datetime, timezone
from pathlib import Path

CHANNEL_ID = "UCrciXW6-dnwJnoklOWxZrHg"  # @SageSedivecmusic
FEED_URL   = f"https://www.youtube.com/feeds/videos.xml?channel_id={CHANNEL_ID}"

# ── Albums ────────────────────────────────────────────────────────────────────
# A video's album comes from ALBUM_BY_VIDEO first, then from a hashtag in its
# YouTube description (#reality / #friendship). Anything else is left
# without an album and shown under "More Originals" on the songs page.
ALBUM_BY_VIDEO = {
    # Reality
    "llGEQ6ZeL-0": "Reality",     # Pinterest Boards
    "Zl1XmFt2qB0": "Reality",     # Flutters
    "bwMRYl_DHJc": "Reality",     # Lavender Moon
    # Friendship
    "pKkU59t4uLE": "Friendship",  # Friendship
    "lxhmsRa8f6c": "Friendship",  # Soul Sisters
    "hp55ZbRweeE": "Friendship",  # What it Takes
    "O6se4gSyUH0": "Friendship",  # Strangers
    "fEtIo9AJN50": "Friendship",  # Destroyed
    "JU1lxhKOGYA": "Friendship",  # Best Friends
}
ALBUM_HASHTAGS = {"#reality": "Reality", "#friendship": "Friendship"}


def album_for(video_id: str, description: str) -> str | None:
    if video_id in ALBUM_BY_VIDEO:
        return ALBUM_BY_VIDEO[video_id]
    desc = (description or "").lower()
    for tag, album in ALBUM_HASHTAGS.items():
        if tag in desc:
            return album
    return None


ROOT     = Path(__file__).parent.parent
JSON_OUT = ROOT / "music" / "songs" / "youtube.json"

NS = {
    "atom":  "http://www.w3.org/2005/Atom",
    "yt":    "http://www.youtube.com/xml/schemas/2015",
    "media": "http://search.yahoo.com/mrss/",
}


RETRY_DELAYS = (10, 30, 60)  # seconds to wait before each retry


def fetch_feed() -> bytes:
    """Fetch the RSS feed, retrying on YouTube's frequent 5xx / network errors."""
    req = urllib.request.Request(FEED_URL, headers={"User-Agent": "Mozilla/5.0"})
    for attempt, delay in enumerate((0, *RETRY_DELAYS), start=1):
        if delay:
            print(f"  Retrying in {delay}s...")
            time.sleep(delay)
        try:
            with urllib.request.urlopen(req, timeout=20) as r:
                return r.read()
        except urllib.error.HTTPError as e:
            if e.code < 500 or attempt > len(RETRY_DELAYS):
                raise
            print(f"  ✗ Attempt {attempt}: HTTP {e.code} {e.reason}")
        except (urllib.error.URLError, TimeoutError) as e:
            if attempt > len(RETRY_DELAYS):
                raise
            print(f"  ✗ Attempt {attempt}: {e}")
    raise RuntimeError("unreachable")


def main() -> None:
    root = ET.fromstring(fetch_feed())

    fetched_at = datetime.now(timezone.utc).isoformat()
    videos = []
    for entry in root.findall("atom:entry", NS):
        link = entry.find("atom:link[@rel='alternate']", NS).get("href", "")
        if "/shorts/" in link:
            continue
        vid  = entry.findtext("yt:videoId", namespaces=NS)
        desc = entry.findtext("media:group/media:description", default="", namespaces=NS)
        videos.append({
            "id":         vid,
            "title":      entry.findtext("atom:title", namespaces=NS),
            "album":      album_for(vid, desc),
            "url":        f"https://www.youtube.com/watch?v={vid}",
            "thumbnail":  f"https://i.ytimg.com/vi/{vid}/maxresdefault.jpg",
            "published":  entry.findtext("atom:published", namespaces=NS),
            "fetched_at": fetched_at,
        })

    if not videos and JSON_OUT.exists():
        sys.exit("No videos found in feed — leaving existing youtube.json untouched.")

    JSON_OUT.write_text(json.dumps(videos, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    print(f"✓ Wrote {len(videos)} videos to {JSON_OUT.relative_to(ROOT)}")


if __name__ == "__main__":
    main()
