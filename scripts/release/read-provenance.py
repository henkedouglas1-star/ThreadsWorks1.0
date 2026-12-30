"""Only emit validated, single-line GitHub outputs from this run attempt."""
import json
import re
import sys
from verify_image_source import IMAGE
from pathlib import Path


def collect(root, attempt):
    result = {}
    for stage in ("preview", "production"):
        name = f"{stage}.json"
        paths = [root / name, root / f"verified-{stage}-{attempt}" / name]
        existing = [p for p in paths if p.is_file()]
        if not existing:
            continue
        if len(existing) != 1 or existing[0].stat().st_size > 4096:
            raise ValueError("Ambiguous or oversized provenance")
        record = json.loads(existing[0].read_text())
        patterns = {
            "commit": r"[a-f0-9]{40}",
            "imageDigest": re.escape(IMAGE) + r"@sha256:[a-f0-9]{64}",
            f"{stage}Revision": r"threadsworks-[a-z0-9-]+",
            "rollbackRevision": r"threadsworks-[a-z0-9-]+",
        }
        rollback = isinstance(record, dict) and record.get("rollbackOnly") is True
        if rollback:
            if stage != "production" or result:
                raise ValueError("Unexpected rollback record")
            record.pop("rollbackOnly")
            del patterns["commit"], patterns["imageDigest"]
        if not isinstance(record, dict) or record.keys() != patterns.keys():
            raise ValueError("Unexpected provenance fields")
        for key, pattern in patterns.items():
            if not isinstance(record[key], str) or not re.fullmatch(pattern, record[key]):
                raise ValueError(f"Invalid {key}")
        if result and result["commit"] != record["commit"]:
            raise ValueError("Preview and production commits differ")
        # A Cloud Run platform digest may differ from the published OCI index.
        result.update(record)
        if rollback:
            result["rollbackOnly"] = "true"
    if not result:
        raise ValueError("No verified release record for this attempt")
    return result


if __name__ == "__main__":
    for key, value in collect(Path(sys.argv[1]), int(sys.argv[2])).items():
        print(f"{key}={value}")
