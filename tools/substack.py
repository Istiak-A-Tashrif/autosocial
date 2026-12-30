#!/usr/bin/env python3
"""Read Substack posts that are free to all readers.

Use: python tools/substack.py https://<publication>            # the newest 200 posts
     python tools/substack.py https://<publication>/p/<post>   # the text of one post, with its links

It does not read a post behind a paywall. The text is a source for facts. Do not copy its words.
"""
import html
import json
import re
import subprocess
import sys
from urllib.parse import quote, urlsplit


def get(url):
    # curl uses the certificates of the computer.
    return json.loads(subprocess.run(["curl", "-sSfL", "-m", "30", url], check=True, capture_output=True).stdout)


def main():
    if len(sys.argv) != 2 or urlsplit(sys.argv[1]).scheme != "https":
        raise SystemExit(__doc__)
    url = urlsplit(sys.argv[1])
    site, post = f"https://{url.netloc}/api/v1", re.match(r"/p/([\w-]+)", url.path)
    if not post:
        # Some publications use a cursor for the next page. Others use an offset.
        more, seen = "", set()
        while len(seen) < 200:
            found = get(f"{site}/archive?sort=new&limit=25{more}")
            posts = [p for p in (found["posts"] if isinstance(found, dict) else found) if p["id"] not in seen]
            for p in posts:
                seen.add(p["id"])
                print(p["post_date"][:10], "free" if p["audience"] == "everyone" else "PAID", p["title"], p["canonical_url"], sep=" | ")
            cursor = found.get("nextCursor") if isinstance(found, dict) else None
            if not posts or (isinstance(found, dict) and not cursor):
                break
            more = f"&cursor={quote(cursor)}" if cursor else f"&offset={len(seen)}"
        return
    p = get(f"{site}/posts/{post[1]}")
    if p["audience"] != "everyone":
        raise SystemExit("This post is behind a paywall. Pick a free post.")
    text = re.sub(r'<a [^>]*href="([^"]+)"[^>]*>(.*?)</a>', r"\2 [\1]", p["body_html"], flags=re.S)
    text = html.unescape(re.sub(r"<[^>]+>", "", re.sub(r"</(p|h\d|li|div)>", "\n", text)))
    print(p["title"], p["post_date"][:10], p["canonical_url"], re.sub(r"\n\s*\n+", "\n", text), sep="\n")


if __name__ == "__main__":
    main()
