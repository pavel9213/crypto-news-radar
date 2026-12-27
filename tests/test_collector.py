import importlib.util
import unittest
from pathlib import Path

SCRIPT = Path(__file__).resolve().parents[1] / "scripts" / "collect_news.py"
SPEC = importlib.util.spec_from_file_location("collect_news", SCRIPT)
collector = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(collector)


class CollectorTests(unittest.TestCase):
    def test_normalize_url_removes_tracking_and_fragment(self):
        self.assertEqual(
            collector.normalize_url("https://Example.com/story?utm_source=x&id=4#section"),
            "https://example.com/story?id=4",
        )

    def test_rejects_non_http_urls(self):
        self.assertEqual(collector.normalize_url("javascript:alert(1)"), "")
        self.assertEqual(collector.normalize_url("mailto:test@example.com"), "")

    def test_parse_rss_item(self):
        xml = b"""<?xml version="1.0"?>
        <rss version="2.0"><channel><item>
          <title>Protocol upgrade announced</title>
          <link>https://example.org/post?utm_medium=rss</link>
          <pubDate>Tue, 27 Oct 2026 10:00:00 GMT</pubDate>
          <description>A useful update</description>
        </item></channel></rss>"""
        source = {"id": "example", "name": "Example", "topics": ["blockchain"], "language": "en", "trust": "primary"}
        events = collector.parse_feed(xml, source)
        self.assertEqual(len(events), 1)
        self.assertEqual(events[0]["title"], "Protocol upgrade announced")
        self.assertEqual(events[0]["url"], "https://example.org/post")
        self.assertEqual(events[0]["published_at"], "2026-10-27T10:00:00+00:00")

    def test_parse_atom_link_attribute(self):
        xml = b"""<feed xmlns="http://www.w3.org/2005/Atom"><entry>
          <title>Research paper</title><link href="https://example.org/research" rel="alternate"/>
          <updated>2026-10-27T10:00:00Z</updated><summary>Abstract</summary>
        </entry></feed>"""
        events = collector.parse_feed(xml, {"id": "lab", "name": "Lab", "topics": ["research"]})
        self.assertEqual(len(events), 1)
        self.assertEqual(events[0]["url"], "https://example.org/research")
        self.assertEqual(events[0]["summary"], "Abstract")

    def test_extracts_rss_media_thumbnail(self):
        xml = b"""<rss><channel><item><title>Story</title><link>https://example.org/story</link>
        <media:thumbnail xmlns:media="http://search.yahoo.com/mrss/" url="/images/thumb.jpg" />
        </item></channel></rss>"""
        item = collector.ET.fromstring(xml).find("./channel/item")
        self.assertEqual(collector.extract_feed_image(item, "https://example.org/story"), "https://example.org/images/thumb.jpg")

    def test_extracts_media_content_image(self):
        xml = b"""<item xmlns:media="http://search.yahoo.com/mrss/"><media:content url="https://example.org/cover.webp" medium="image" /></item>"""
        item = collector.ET.fromstring(xml)
        self.assertEqual(collector.extract_feed_image(item, "https://example.org/story"), "https://example.org/cover.webp")

    def test_extracts_atom_image_enclosure(self):
        xml = b"""<entry xmlns="http://www.w3.org/2005/Atom"><link rel="enclosure" type="image/jpeg" href="https://example.org/cover.jpg" /></entry>"""
        item = collector.ET.fromstring(xml)
        self.assertEqual(collector.extract_feed_image(item, "https://example.org/story"), "https://example.org/cover.jpg")

    def test_ignores_non_image_enclosures(self):
        xml = b"""<entry><enclosure type="audio/mpeg" url="https://example.org/audio.mp3" /></entry>"""
        item = collector.ET.fromstring(xml)
        self.assertEqual(collector.extract_feed_image(item, "https://example.org/story"), "")

    def test_extracts_open_graph_image_and_resolves_relative_url(self):
        html = b'<html><head><meta property="og:image" content="/images/cover.jpg"></head></html>'
        self.assertEqual(
            collector.extract_article_image(html, "https://example.org/story"),
            "https://example.org/images/cover.jpg",
        )

    def test_prefers_open_graph_image_to_twitter_image(self):
        html = b'<meta name="twitter:image" content="https://example.org/twitter.jpg"><meta property="og:image" content="https://example.org/og.jpg">'
        self.assertEqual(
            collector.extract_article_image(html, "https://example.org/story"),
            "https://example.org/og.jpg",
        )

    def test_ignores_non_http_image_urls(self):
        html = b'<meta property="og:image" content="javascript:alert(1)">'
        self.assertEqual(collector.extract_article_image(html, "https://example.org/story"), "")

    def test_groups_similar_headlines_from_different_sources(self):
        events = [
            {
                "id": "source-a", "source_id": "coindesk",
                "title": "Major Bitcoin Exchange Announces New ETF Approval",
                "published_at": "2026-12-07T10:00:00+00:00",
            },
            {
                "id": "source-b", "source_id": "decrypt",
                "title": "Bitcoin Exchange Announces New ETF Approval",
                "published_at": "2026-12-07T11:00:00+00:00",
            },
        ]
        collector.group_related_events(events)
        self.assertEqual(events[0]["story_group_id"], events[1]["story_group_id"])
        self.assertEqual(events[0]["story_group_size"], 2)

    def test_marks_a_new_publisher_added_to_an_existing_story(self):
        previous = {"events": [
            {"id": "source-a", "source_id": "coindesk", "source_name": "CoinDesk", "story_group_id": "old-group"},
            {"id": "source-b", "source_id": "decrypt", "source_name": "Decrypt", "story_group_id": "old-group"},
        ]}
        current = [
            {"id": "source-a", "source_id": "coindesk", "source_name": "CoinDesk", "title": "Major Bitcoin Exchange Announces New ETF Approval", "published_at": "2026-12-07T10:00:00+00:00"},
            {"id": "source-b", "source_id": "decrypt", "source_name": "Decrypt", "title": "Bitcoin Exchange Announces New ETF Approval", "published_at": "2026-12-07T11:00:00+00:00"},
            {"id": "source-c", "source_id": "cointelegraph", "source_name": "Cointelegraph", "title": "Bitcoin Exchange Announces New ETF Approval", "published_at": "2026-12-07T12:00:00+00:00"},
        ]
        collector.group_related_events(current)
        collector.annotate_coverage_growth(current, previous)
        self.assertEqual(current[0]["coverage_growth_count"], 1)
        self.assertEqual(current[0]["coverage_growth_sources"], ["Cointelegraph"])
        self.assertEqual(current[2]["coverage_growth_sources"], ["Cointelegraph"])

    def test_does_not_count_an_existing_publisher_as_new_coverage(self):
        previous = {"events": [
            {"id": "source-a", "source_id": "coindesk", "source_name": "CoinDesk", "story_group_id": "old-group"},
            {"id": "source-b", "source_id": "decrypt", "source_name": "Decrypt", "story_group_id": "old-group"},
        ]}
        current = [
            {"id": "source-a", "source_id": "coindesk", "source_name": "CoinDesk", "story_group_id": "new-group"},
            {"id": "source-b", "source_id": "decrypt", "source_name": "Decrypt", "story_group_id": "new-group"},
            {"id": "source-c", "source_id": "coindesk", "source_name": "CoinDesk", "story_group_id": "new-group"},
        ]
        collector.annotate_coverage_growth(current, previous)
        self.assertEqual(current[0]["coverage_growth_count"], 0)
        self.assertEqual(current[2]["coverage_growth_sources"], [])
    def test_does_not_group_same_source_or_old_stories(self):
        same_source = [
            {
                "id": "same-a", "source_id": "coindesk",
                "title": "Major Bitcoin Exchange Announces New ETF Approval",
                "published_at": "2026-12-07T10:00:00+00:00",
            },
            {
                "id": "same-b", "source_id": "coindesk",
                "title": "Bitcoin Exchange Announces New ETF Approval",
                "published_at": "2026-12-07T11:00:00+00:00",
            },
        ]
        old_story = [
            {
                "id": "old-a", "source_id": "coindesk",
                "title": "Major Bitcoin Exchange Announces New ETF Approval",
                "published_at": "2026-12-01T10:00:00+00:00",
            },
            {
                "id": "old-b", "source_id": "decrypt",
                "title": "Bitcoin Exchange Announces New ETF Approval",
                "published_at": "2026-12-07T11:00:00+00:00",
            },
        ]
        collector.group_related_events(same_source)
        collector.group_related_events(old_story)
        self.assertNotIn("story_group_id", same_source[0])
        self.assertNotIn("story_group_id", old_story[0])
        self.assertNotIn("story_group_id", old_story[1])

    def test_source_history_tracks_feed_responses_and_expires_old_checks(self):
        from datetime import datetime, timedelta, timezone

        now = datetime.now(timezone.utc).replace(microsecond=0)
        checked_at = now.isoformat()
        old_check = (now - timedelta(days=31)).isoformat()
        previous = {"source_history": [
            {"source_id": "alpha", "checked_at": old_check, "fetch_ok": True, "items": 5},
            {"source_id": "alpha", "checked_at": (now - timedelta(days=2)).isoformat(), "fetch_ok": True, "items": 4},
            {"source_id": "beta", "checked_at": (now - timedelta(days=1)).isoformat(), "fetch_ok": False, "items": 0},
        ]}
        current = [
            {"source_id": "alpha", "fetch_ok": True, "items": 6},
            {"source_id": "beta", "fetch_ok": False, "items": 0},
        ]

        history = collector.update_source_history(current, previous, checked_at)
        self.assertEqual(len(history), 4)
        self.assertFalse(any(item["checked_at"] == old_check for item in history))
        alpha = [item for item in history if item["source_id"] == "alpha"]
        beta = [item for item in history if item["source_id"] == "beta"]
        self.assertEqual(sum(item["fetch_ok"] for item in alpha), 2)
        self.assertEqual(len(beta), 2)
        self.assertFalse(beta[-1]["fetch_ok"])

    def test_source_history_limits_checks_per_source(self):
        from datetime import datetime, timedelta, timezone

        now = datetime.now(timezone.utc).replace(microsecond=0)
        previous = {"source_history": [
            {"source_id": "alpha", "checked_at": (now - timedelta(hours=i)).isoformat(), "fetch_ok": True, "items": 1}
            for i in range(510, 0, -1)
        ]}
        history = collector.update_source_history([], previous, now.isoformat())
        alpha = [item for item in history if item["source_id"] == "alpha"]
        self.assertEqual(len(alpha), collector.MAX_SOURCE_HISTORY_PER_SOURCE)


    def test_source_rating_history_records_daily_30_day_snapshots(self):
        from datetime import datetime, timedelta, timezone

        now = datetime(2026, 12, 22, 12, 0, tzinfo=timezone.utc)
        history = [
            {"source_id": "alpha", "checked_at": (now - timedelta(days=1)).isoformat(), "fetch_ok": True},
            {"source_id": "alpha", "checked_at": (now - timedelta(hours=1)).isoformat(), "fetch_ok": False},
            {"source_id": "beta", "checked_at": (now - timedelta(hours=1)).isoformat(), "fetch_ok": True},
        ]
        previous = {"source_rating_history": []}
        snapshots = collector.update_source_rating_history(history, previous, now.isoformat())
        self.assertEqual(len(snapshots), 1)
        alpha = next(item for item in snapshots[0]["sources"] if item["source_id"] == "alpha")
        beta = next(item for item in snapshots[0]["sources"] if item["source_id"] == "beta")
        self.assertEqual((alpha["checks"], alpha["successes"], alpha["rate"]), (2, 1, 50.0))
        self.assertEqual(alpha["rating"], "building-baseline")
        self.assertEqual(beta["rating"], "building-baseline")

    def test_source_rating_history_adds_only_one_snapshot_per_day(self):
        from datetime import datetime, timedelta, timezone

        first = datetime(2026, 12, 22, 8, 0, tzinfo=timezone.utc)
        previous = {"source_rating_history": [{
            "checked_at": first.isoformat(),
            "sources": [{"source_id": "alpha", "checks": 14, "successes": 14, "rate": 100.0, "rating": "stable"}],
        }]}
        history = [{"source_id": "alpha", "checked_at": first.isoformat(), "fetch_ok": True}]
        same_day = collector.update_source_rating_history(history, previous, (first + timedelta(hours=8)).isoformat())
        self.assertEqual(len(same_day), 1)
        next_day = collector.update_source_rating_history(
            history, {"source_rating_history": same_day}, (first + timedelta(days=1)).isoformat()
        )
        self.assertEqual(len(next_day), 2)

    def test_source_rating_history_expires_old_snapshots_and_caps_length(self):
        from datetime import datetime, timedelta, timezone

        now = datetime(2026, 12, 22, 12, 0, tzinfo=timezone.utc)
        previous = {"source_rating_history": [
            {"checked_at": (now - timedelta(days=days)).isoformat(), "sources": []}
            for days in range(100, 0, -1)
        ]}
        snapshots = collector.update_source_rating_history([], previous, now.isoformat())
        self.assertLessEqual(len(snapshots), collector.MAX_SOURCE_RATING_SNAPSHOTS)
        self.assertTrue(all(
            datetime.fromisoformat(item["checked_at"]) >= now - timedelta(days=collector.SOURCE_RATING_HISTORY_DAYS)
            for item in snapshots
        ))

    def test_source_rating_thresholds_are_explicit(self):
        self.assertEqual(collector.source_rating(13, 13), "building-baseline")
        self.assertEqual(collector.source_rating(14, 14), "stable")
        self.assertEqual(collector.source_rating(20, 19), "reliable")
        self.assertEqual(collector.source_rating(20, 18), "intermittent")
        self.assertEqual(collector.source_rating(20, 16), "frequent-errors")

    def test_source_alert_history_tracks_incident_and_confirmed_recovery(self):
        from datetime import datetime, timedelta, timezone

        now = datetime(2026, 12, 27, 8, 0, tzinfo=timezone.utc)
        history = [
            {"source_id": "alpha", "checked_at": (now - timedelta(hours=2-i)).isoformat(), "fetch_ok": False, "items": 0}
            for i in range(3)
        ]
        first = collector.update_source_alert_history(history, {}, now.isoformat(), ["alpha"])
        self.assertEqual(len(first), 1)
        self.assertEqual(first[0]["type"], "critical")
        self.assertEqual(first[0]["status"], "active")
        started_at = first[0]["started_at"]

        one_success = history + [{"source_id": "alpha", "checked_at": (now + timedelta(hours=1)).isoformat(), "fetch_ok": True, "items": 1}]
        still_open = collector.update_source_alert_history(
            one_success, {"source_alert_history": first}, (now + timedelta(hours=1)).isoformat(), ["alpha"]
        )
        self.assertEqual(len(still_open), 1)
        self.assertEqual(still_open[0]["status"], "active")
        self.assertEqual(still_open[0]["started_at"], started_at)

        recovered_checks = one_success + [
            {"source_id": "alpha", "checked_at": (now + timedelta(hours=i)).isoformat(), "fetch_ok": True, "items": 1}
            for i in (2, 3)
        ]
        recovered = collector.update_source_alert_history(
            recovered_checks, {"source_alert_history": still_open}, (now + timedelta(hours=3)).isoformat(), ["alpha"]
        )
        self.assertEqual(len(recovered), 1)
        self.assertEqual(recovered[0]["status"], "resolved")
        self.assertEqual(recovered[0]["resolution"], "recovered")
        self.assertEqual(recovered[0]["started_at"], started_at)
        self.assertEqual(recovered[0]["resolved_at"], (now + timedelta(hours=3)).isoformat())

    def test_source_alert_history_does_not_duplicate_continuous_incidents(self):
        from datetime import datetime, timedelta, timezone

        now = datetime(2026, 12, 27, 8, 0, tzinfo=timezone.utc)
        history = [
            {"source_id": "alpha", "checked_at": (now - timedelta(hours=2-i)).isoformat(), "fetch_ok": False, "items": 0}
            for i in range(3)
        ]
        first = collector.update_source_alert_history(history, {}, now.isoformat(), ["alpha"])
        next_time = now + timedelta(hours=2)
        history.append({"source_id": "alpha", "checked_at": next_time.isoformat(), "fetch_ok": False, "items": 0})
        updated = collector.update_source_alert_history(
            history, {"source_alert_history": first}, next_time.isoformat(), ["alpha"]
        )
        self.assertEqual(len(updated), 1)
        self.assertEqual(updated[0]["started_at"], first[0]["started_at"])
        self.assertEqual(updated[0]["last_seen_at"], next_time.isoformat())

    def test_source_alert_history_records_degraded_incidents(self):
        from datetime import datetime, timedelta, timezone

        now = datetime(2026, 12, 27, 8, 0, tzinfo=timezone.utc)
        history = []
        for days_ago in range(29, 7, -3):
            history.append({
                "source_id": "alpha",
                "checked_at": (now - timedelta(days=days_ago)).isoformat(),
                "fetch_ok": True,
                "items": 1,
            })
        for index, success in enumerate([False, False, True, False, False, True, False]):
            history.append({
                "source_id": "alpha",
                "checked_at": (now - timedelta(days=6-index)).isoformat(),
                "fetch_ok": success,
                "items": 1 if success else 0,
            })
        incidents = collector.update_source_alert_history(history, {}, now.isoformat(), ["alpha"])
        self.assertEqual(len(incidents), 1)
        self.assertEqual(incidents[0]["type"], "degraded")
        self.assertEqual(incidents[0]["status"], "active")

    def test_source_alert_history_expires_incidents_after_90_days(self):
        from datetime import datetime, timedelta, timezone

        now = datetime(2026, 12, 27, 8, 0, tzinfo=timezone.utc)
        previous = {"source_alert_history": [{
            "source_id": "alpha", "type": "critical",
            "started_at": (now - timedelta(days=91)).isoformat(),
            "last_seen_at": (now - timedelta(days=91)).isoformat(),
            "resolved_at": (now - timedelta(days=90)).isoformat(),
            "status": "resolved", "resolution": "recovered",
        }]}
        result = collector.update_source_alert_history([], previous, now.isoformat(), ["alpha"])
        self.assertEqual(result, [])

    def test_invalid_date_is_unknown_not_guessed(self):
        self.assertIsNone(collector.parse_date("not-a-date"))


if __name__ == "__main__":
    unittest.main()
