#!/usr/bin/env python3
"""Classify the exact Website CI checkout for optional qualification."""
import json
import os
from pathlib import Path
import re
import subprocess


SHA = re.compile(r"[0-9a-f]{40}")
DOC = re.compile(rb"README\.md|docs/(?:[A-Za-z0-9_-]+/)*[A-Za-z0-9_.-]+\.md")
DOC_CHANGE = re.compile(
    rb":(?:000000|100644) (?:000000|100644) [0-9a-f]+ [0-9a-f]+ [ADM]"
)


def git(*args):
    return subprocess.check_output(["git", *args], stderr=subprocess.DEVNULL, timeout=20)


def tracked_docs_only(base, head):
    diff = git("diff", "--raw", "-z", "--no-renames", "--no-ext-diff", base, head)
    if not diff or not diff.endswith(b"\0"):
        return False
    fields = diff[:-1].split(b"\0")
    return len(fields) % 2 == 0 and all(
        DOC_CHANGE.fullmatch(metadata) and DOC.fullmatch(path)
        for metadata, path in zip(fields[::2], fields[1::2])
    )


def docs_only(event_name, event, checkout_sha):
    if not SHA.fullmatch(checkout_sha) or git("rev-parse", "HEAD").decode().strip() != checkout_sha:
        return False

    if event_name == "pull_request":
        request = event["pull_request"]
        base, head = request["base"]["sha"], request["head"]["sha"]
        if not SHA.fullmatch(base) or not SHA.fullmatch(head):
            return False
        # The built-in PR checkout is the synthetic merge. Bind both parents
        # before trusting its difference against the base used by GitHub.
        commit_header = git("cat-file", "-p", checkout_sha).split(b"\n\n", 1)[0]
        parents = [line[7:].decode() for line in commit_header.splitlines()
                   if line.startswith(b"parent ")]
        if parents != [base, head]:
            return False
    elif event_name == "push":
        base = event["before"]
        if (event["after"] != checkout_sha or event.get("forced") is not False
                or not SHA.fullmatch(base) or base == "0" * 40):
            return False
        # A push can contain more than one commit. Fetch the old endpoint if
        # it is outside the checkout's shallow history.
        try:
            git("cat-file", "-e", base + "^{commit}")
        except subprocess.CalledProcessError:
            git("fetch", "--no-tags", "--depth=1", "--filter=blob:none", "origin", base)
    else:
        return False

    return tracked_docs_only(base, checkout_sha)


def main():
    try:
        event = json.loads(Path(os.environ["GITHUB_EVENT_PATH"]).read_text(encoding="utf-8"))
        result = docs_only(os.environ["GITHUB_EVENT_NAME"], event, os.environ["GITHUB_SHA"])
    except (KeyError, TypeError, ValueError, OSError, subprocess.SubprocessError):
        result = False
    with Path(os.environ["GITHUB_OUTPUT"]).open("a", encoding="utf-8") as output:
        print(f"docs_only={str(result).lower()}", file=output)


if __name__ == "__main__":
    main()
