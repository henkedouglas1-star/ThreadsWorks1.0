#!/usr/bin/env python3
"""
Authenticated Release Notification & Structured Audit Logger.

Sends release success/failure/rollback notifications to henkedouglas1@gmail.com
via Resend (RESEND_API_KEY) or authenticated SMTP (RELEASE_SMTP_HOST/USER/PASS).
Writes a structured JSON audit record (`RELEASE_AUDIT_FILE`) on every run.
Never fabricates email delivery if notification credentials are unconfigured.
"""
import json
import os
import smtplib
import sys
import urllib.request
from datetime import datetime, timezone
from email.message import EmailMessage
from pathlib import Path


def build_audit_record() -> dict:
    return {
        "timestamp": datetime.now(timezone.utc).isoformat(),
        "status": os.environ.get("RELEASE_STATUS", "unknown"),
        "stage": os.environ.get("RELEASE_STAGE", "unknown"),
        "commit": os.environ.get("SOURCE_COMMIT", ""),
        "imageDigest": os.environ.get("IMAGE_DIGEST", ""),
        "previewRevision": os.environ.get("PREVIEW_REVISION", ""),
        "productionRevision": os.environ.get("PRODUCTION_REVISION", ""),
        "rollbackRevision": os.environ.get("ROLLBACK_REVISION", ""),
        "runUrl": os.environ.get("GITHUB_RUN_URL", ""),
        "recipient": os.environ.get("RELEASE_NOTIFY_TO", "henkedouglas1@gmail.com"),
        "summary": os.environ.get("RELEASE_SUMMARY", ""),
    }


def send_via_resend(api_key: str, from_addr: str, to_addr: str, subject: str, body: str) -> bool:
    payload = json.dumps({
        "from": from_addr,
        "to": [to_addr],
        "subject": subject,
        "text": body,
    }).encode("utf-8")
    req = urllib.request.Request(
        "https://api.resend.com/emails",
        data=payload,
        headers={
            "Authorization": f"Bearer {api_key}",
            "Content-Type": "application/json",
        },
        method="POST",
    )
    with urllib.request.urlopen(req, timeout=15) as resp:
        return 200 <= resp.status < 300


def send_via_smtp(host: str, port: int, user: str, password: str, from_addr: str, to_addr: str, subject: str, body: str) -> bool:
    msg = EmailMessage()
    msg["From"] = from_addr
    msg["To"] = to_addr
    msg["Subject"] = subject
    msg.set_content(body)
    with smtplib.SMTP(host, port, timeout=15) as server:
        server.starttls()
        server.login(user, password)
        server.send_message(msg)
    return True


def main() -> int:
    audit = build_audit_record()
    recipient = audit["recipient"]
    status = audit["status"].upper()
    subject = f"[ThreadsWorks Release: {status}] {audit['stage']} ({audit['commit'][:7] or 'manual'})"
    body = "\n".join([
        f"ThreadsWorks Autonomous Release Report",
        f"Status: {status}",
        f"Stage: {audit['stage']}",
        f"Commit: {audit['commit'] or 'n/a'}",
        f"Image Digest: {audit['imageDigest'] or 'n/a'}",
        f"Preview Revision: {audit['previewRevision'] or 'n/a'}",
        f"Production Revision: {audit['productionRevision'] or 'n/a'}",
        f"Rollback Revision: {audit['rollbackRevision'] or 'n/a'}",
        f"Summary: {audit['summary'] or 'n/a'}",
        f"Workflow Run: {audit['runUrl'] or 'n/a'}",
    ])

    delivery_state = "not_configured"
    resend_key = os.environ.get("RESEND_API_KEY", "").strip()
    smtp_host = os.environ.get("RELEASE_SMTP_HOST", "").strip()
    smtp_user = os.environ.get("RELEASE_SMTP_USER", "").strip()
    smtp_pass = os.environ.get("RELEASE_SMTP_PASS", "").strip()
    from_addr = os.environ.get("RELEASE_NOTIFY_FROM", "releases@threadsworks.com").strip()

    try:
        if resend_key:
            ok = send_via_resend(resend_key, from_addr, recipient, subject, body)
            delivery_state = "sent_resend" if ok else "failed_resend"
        elif smtp_host and smtp_user and smtp_pass:
            port = int(os.environ.get("RELEASE_SMTP_PORT", "587"))
            ok = send_via_smtp(smtp_host, port, smtp_user, smtp_pass, from_addr, recipient, subject, body)
            delivery_state = "sent_smtp" if ok else "failed_smtp"
    except Exception as exc:
        delivery_state = f"delivery_error:{exc.__class__.__name__}"

    audit["notificationDelivery"] = delivery_state
    audit_path = Path(os.environ.get("RELEASE_AUDIT_FILE", "release-audit.json"))
    audit_path.write_text(json.dumps(audit, indent=2) + "\n", encoding="utf-8")

    summary_path = os.environ.get("GITHUB_STEP_SUMMARY", "").strip()
    if summary_path:
        with open(summary_path, "a", encoding="utf-8") as fh:
            fh.write(f"### Release Audit ({status})\n```json\n{json.dumps(audit, indent=2)}\n```\n")

    if not delivery_state.startswith("sent_"):
        print(f"::warning::Release email delivery status: {delivery_state}")
    print(json.dumps(audit))
    return 0


if __name__ == "__main__":
    sys.exit(main())
