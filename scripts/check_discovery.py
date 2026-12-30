"""Run python3 scripts/check_discovery.py against production. No credentials required.
Checks public responses only. UA simulation cannot verify real crawler IP access or indexing.
"""
import concurrent.futures as futures
import json
import re
import urllib.request
import urllib.robotparser
import xml.etree.ElementTree as ET
from html.parser import HTMLParser
from urllib.parse import urlsplit

SITE = "https://threadsworks.com"
MAP = SITE + "/sitemap.xml"
BOTS = ("OAI-SearchBot", "Googlebot", "bingbot", "PerplexityBot")


def fetch(url, agent="ThreadsWorksDiscovery/1.0"):
    request = urllib.request.Request(url, headers={"User-Agent": agent})
    with urllib.request.urlopen(request, timeout=20) as response:
        if response.status != 200 or response.url != url:
            raise ValueError(f"{response.status} {response.url}")
        return response.read().decode("utf-8"), response.headers


class Page(HTMLParser):
    def __init__(self, html):
        super().__init__()
        self.canonical, self.directives, self.body, self.data = [], [], [], []
        self.in_body = self.hidden = self.ld = self.heading = False
        self.feed(html)
        self.close()

    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        if tag == "link" and "canonical" in a.get("rel", "").lower().split():
            self.canonical.append(a.get("href"))
        if tag == "meta" and a.get("name", "").lower() in ("robots", *(b.lower() for b in BOTS)):
            self.directives.append(a.get("content", ""))
        if tag == "body":
            self.in_body = True
        if tag in ("script", "style", "noscript"):
            self.hidden = True
            self.ld = a.get("type") == "application/ld+json"
        if tag == "h1" and self.in_body and not self.hidden:
            self.heading = True

    def handle_endtag(self, tag):
        if tag in ("script", "style", "noscript"):
            self.hidden = self.ld = False
        if tag == "body":
            self.in_body = False

    def handle_data(self, data):
        if self.ld:
            self.data.append(json.loads(data))
        elif self.in_body and not self.hidden:
            self.body.append(data)


def inspect(page, url, headers):
    issues = []
    text = " ".join(" ".join(page.body).split())
    if not page.heading or len(text) < 150:
        issues.append("check SSR heading/body")
    if page.canonical != [url]:
        issues.append(f"canonical {page.canonical}")
    directives = page.directives + headers.get_all("X-Robots-Tag", [])
    if re.search(r"\b(noindex|none|nosnippet|nofollow)\b", " ".join(directives), re.I):
        issues.append(str(directives))
    if url in (SITE + "/", SITE + "/pricing"):
        apps = [d for d in page.data if isinstance(d, dict) and d.get("@type") == "SoftwareApplication"
                and d.get("name") == "ThreadsWorks" and d.get("url") == SITE + "/"]
        if len(apps) != 1:
            issues.append("missing or duplicate ThreadsWorks application")
        elif url.endswith("/pricing"):
            expected = set(re.findall(r"\$(\d+(?:\.\d+)?)/(month|year)", text))
            offers = apps[0].get("offers", [])
            actual = {(str(o["price"]), o["priceSpecification"]["unitText"]) for o in offers}
            if len(expected) < 3 or actual != expected or len(offers) != len(expected) or any(
                    o.get("@type") != "Offer" or o.get("priceCurrency") != "USD"
                    or o.get("url") != url for o in offers):
                issues.append(f"offer mismatch {sorted(actual)} vs {sorted(expected)}")
    return issues


def main():
    rules, _ = fetch(SITE + "/robots.txt")
    robots = urllib.robotparser.RobotFileParser()
    robots.parse(rules.splitlines())
    xml, headers = fetch(MAP)
    urls = [e.text for e in ET.fromstring(xml).findall("{*}url/{*}loc")]
    if (MAP not in (robots.site_maps() or []) or "xml" not in headers.get_content_type()
            or len(urls) != len(set(urls)) or not {SITE + "/", SITE + "/pricing"} <= set(urls)
            or any(not u.startswith(SITE + "/") or urlsplit(u).fragment for u in urls)):
        raise ValueError("Invalid sitemap, duplicates, foreign URLs or missing core pages")
    print(f"robots.txt and sitemap.xml HTTP 200, {len(urls)} URLs")

    def check(item):
        url, bot = item
        issues = [b + " blocked" for b in BOTS if not robots.can_fetch(b, url)]
        try:
            html, headers = fetch(url, bot) if bot else fetch(url)
            issues.extend(inspect(Page(html), url, headers))
        except Exception as error:
            issues.append(str(error))
        print(bot or "default", url, issues or "OK", flush=True)
        return bool(issues)

    jobs = [(u, "") for u in urls] + [(SITE + p, b) for b in BOTS
                                     for p in ("/", "/pricing", "/threads-scheduler")]
    with futures.ThreadPoolExecutor(max_workers=4) as pool:
        failures = sum(pool.map(check, jobs))
    print(f"{failures} of {len(jobs)} responses flagged")
    return int(bool(failures))


if __name__ == "__main__":
    raise SystemExit(main())
