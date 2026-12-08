import importlib.util
import json
import tempfile
import unittest
from pathlib import Path
from xml.etree import ElementTree as ET

SCRIPT = Path(__file__).resolve().parents[1] / "scripts" / "generate_seo.py"
SPEC = importlib.util.spec_from_file_location("generate_seo", SCRIPT)
seo = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(seo)


class SeoGenerationTests(unittest.TestCase):
    def test_article_has_unique_social_metadata_and_structured_data(self):
        event = {
            "id": "abc123",
            "title": "A <strong>crypto</strong> headline",
            "summary": "A useful summary for social previews.",
            "url": "https://example.org/story",
            "source_name": "Example News",
            "source_trust": "primary",
            "language": "en",
            "topics": ["defi", "security"],
            "published_at": "2026-11-04T12:00:00+00:00",
            "collected_at": "2026-11-04T12:05:00+00:00",
            "image_url": "https://example.org/cover.jpg",
        }
        page = seo.article_html(event)
        self.assertIn('<meta property="og:type" content="article">', page)
        self.assertIn('name="twitter:card" content="summary_large_image"', page)
        self.assertIn('rel="canonical" href="https://pavel9213.github.io/crypto-news-radar/stories/abc123.html"', page)
        self.assertIn("&lt;strong&gt;", page)
        self.assertNotIn("<strong>crypto</strong>", page)
        marker = '<script type="application/ld+json">'
        structured = page.split(marker, 1)[1].split("</script>", 1)[0]
        parsed = json.loads(structured)
        self.assertEqual(parsed["@type"], "NewsArticle")
        self.assertEqual(parsed["headline"], "A <strong>crypto</strong> headline")
        self.assertEqual(parsed["image"], ["https://example.org/cover.jpg"])

    def test_article_without_image_uses_summary_card(self):
        page = seo.article_html({"id": "noimage", "title": "No image", "url": "https://example.org"})
        self.assertIn('name="twitter:card" content="summary"', page)
        self.assertNotIn('property="og:image"', page)

    def test_rss_feed_contains_recent_story_links_and_source_metadata(self):
        feed = seo.rss_feed([
            {
                "id": "older",
                "title": "Older story",
                "summary": "Older summary",
                "url": "https://example.org/older",
                "source_name": "Example Source",
                "topics": ["defi"],
                "published_at": "2026-11-03T10:00:00+00:00",
            },
            {
                "id": "newer",
                "title": "Newer story & update",
                "url": "https://example.org/newer",
                "source_name": "News Desk",
                "published_at": "2026-11-04T10:00:00+00:00",
            },
            {"id": "../invalid", "title": "Invalid story"},
        ])
        root = ET.fromstring(feed)
        items = root.findall("./channel/item")
        self.assertEqual(len(items), 2)
        self.assertEqual(items[0].findtext("title"), "Newer story & update")
        self.assertEqual(
            items[0].findtext("link"),
            "https://pavel9213.github.io/crypto-news-radar/stories/newer.html",
        )
        self.assertEqual(items[0].findtext("source"), "News Desk")
        self.assertEqual(items[1].findtext("category"), "defi")
        self.assertIn("lastBuildDate", [node.tag for node in root.find("channel")])

    def test_generates_topic_rss_feeds_and_directory(self):
        with tempfile.TemporaryDirectory() as temp:
            output = Path(temp)
            data_dir = seo.ROOT / "data"
            original = data_dir / "news.json"
            original_content = original.read_text(encoding="utf-8")
            try:
                original.write_text(json.dumps({"events": [
                    {
                        "id": "defi001", "title": "DeFi protocol update",
                        "topics": ["defi", "blockchain"],
                        "published_at": "2026-11-04T10:00:00+00:00",
                    },
                    {
                        "id": "security001", "title": "Security incident report",
                        "topics": ["security"],
                        "published_at": "2026-11-04T09:00:00+00:00",
                    },
                ]}), encoding="utf-8")
                seo.generate(output)
            finally:
                original.write_text(original_content, encoding="utf-8")

            defi_root = ET.parse(output / "feeds" / "defi.xml").getroot()
            defi_items = defi_root.findall("./channel/item")
            self.assertEqual(len(defi_items), 1)
            self.assertEqual(defi_items[0].findtext("title"), "DeFi protocol update")
            self.assertEqual(defi_root.findtext("./channel/title"), "Crypto News Radar — Defi")
            security_root = ET.parse(output / "feeds" / "security.xml").getroot()
            self.assertEqual(len(security_root.findall("./channel/item")), 1)
            directory = (output / "feeds.html").read_text(encoding="utf-8")
            self.assertIn('href="feeds/defi.xml"', directory)
            self.assertIn('href="feeds/security.xml"', directory)


    def test_event_page_has_social_metadata_and_collection_structured_data(self):
        members = [
            {
                "id": "report001",
                "title": "First publisher headline",
                "summary": "A concise event overview.",
                "source_name": "Publisher One",
                "url": "https://example.org/one",
                "published_at": "2026-12-06T07:40:00+00:00",
                "topics": ["security", "research"],
            },
            {
                "id": "report002",
                "title": "Second publisher headline",
                "source_name": "Publisher Two",
                "url": "https://example.net/two",
                "published_at": "2026-12-06T11:37:58+00:00",
            },
        ]
        page = seo.event_html(members, "group001")
        self.assertIn('rel="canonical" href="https://pavel9213.github.io/crypto-news-radar/events/group001.html"', page)
        self.assertIn('property="og:title" content="First publisher headline"', page)
        self.assertIn("Publisher One", page)
        self.assertIn("Publisher Two", page)
        self.assertIn("Read original publication", page)
        marker = '<script type="application/ld+json">'
        structured = json.loads(page.split(marker, 1)[1].split("</script>", 1)[0])
        self.assertEqual(structured["@type"], "CollectionPage")
        self.assertEqual(structured["mainEntity"]["numberOfItems"], 2)

    def test_event_page_rejects_unsafe_group_ids_and_single_report(self):
        with self.assertRaises(ValueError):
            seo.event_html([{"title": "A"}, {"title": "B"}], "../escape")
        with self.assertRaises(ValueError):
            seo.event_html([{"title": "Only one"}], "group001")

    def test_rejects_unsafe_story_ids(self):
        with self.assertRaises(ValueError):
            seo.article_html({"id": "../escape", "title": "Unsafe"})

    def test_generates_story_pages_sitemap_and_robots(self):
        with tempfile.TemporaryDirectory() as temp:
            output = Path(temp)
            data_dir = seo.ROOT / "data"
            original = data_dir / "news.json"
            original_content = original.read_text(encoding="utf-8")
            try:
                original.write_text(json.dumps({"events": [
                    {"id": "story001", "title": "Story one", "url": "https://example.org/one", "story_group_id": "group001", "story_group_size": 2},
                    {"id": "story002", "title": "Story two", "url": "https://example.org/two", "story_group_id": "group001", "story_group_size": 2},
                ]}), encoding="utf-8")
                count, urls = seo.generate(output)
            finally:
                original.write_text(original_content, encoding="utf-8")
            self.assertEqual((count, urls), (2, 4))
            self.assertTrue((output / "stories" / "story001.html").exists())
            self.assertTrue((output / "events" / "group001.html").exists())
            self.assertIn("sitemap.xml", (output / "robots.txt").read_text(encoding="utf-8"))
            root = ET.parse(output / "sitemap.xml").getroot()
            self.assertEqual(len(root), 3)


if __name__ == "__main__":
    unittest.main()
