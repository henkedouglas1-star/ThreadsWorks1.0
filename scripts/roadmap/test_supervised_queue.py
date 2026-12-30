import json
import unittest
from unittest.mock import patch

import supervised_queue as queue


def issue(number, labels, criteria=True):
    return {
        "number": number, "title": f"Issue {number}", "url": f"https://github.com/{queue.REPO}/issues/{number}",
        "body": "## Acceptance criteria\n- A verifiable outcome." if criteria else "No checklist.",
        "labels": [{"name": name} for name in labels],
    }


def pull(number, linked, head, repository=queue.REPO, fork=False):
    return {
        "number": number, "headRefName": head, "isCrossRepository": fork,
        "closingIssuesReferences": {
            "nodes": [{"number": n, "repository": {"nameWithOwner": repository}} for n in linked]
        },
    }


class SupervisedQueueTest(unittest.TestCase):
    def test_triage_ranks_approved_work_and_suppresses_overlap(self):
        issues = [
            issue(1, ["dev-ready", "spec-approved"]), issue(2, ["dev-ready", "dependencies"]),
            issue(3, ["dev-ready", "bug"]), issue(4, ["dev-ready", "security"]),
            issue(5, ["dev-ready", "bug", "needs-founder-approval"]),
            issue(6, ["dev-ready", "bug"], criteria=False), issue(7, ["dev-ready", "bug"]),
            issue(8, ["dev-ready", "bug"]), issue(9, ["dev-ready", "bug"]),
            issue(10, ["dev-ready", "bug"]),
        ]
        prs = [
            pull(81, [8], "other-branch"),
            pull(82, [], "work/issue-9"),
            pull(83, [10], "work/issue-10", repository="someone/other", fork=True),
        ]
        result = queue.issue_queue(issues, prs, {7})
        self.assertEqual([item["number"] for item in result if item["state"] == "ready"], [4, 3, 10, 2, 1])
        states = {item["number"]: item["state"] for item in result}
        self.assertEqual([states[i] for i in range(5, 10)],
                         ["blocked", "needs_triage", "claimed", "in_review", "in_review"])

    def test_wrong_identity_cannot_claim(self):
        with patch.object(queue, "_verify_origin"), patch.object(queue, "_run_out", return_value="founder"),              patch.object(queue, "run") as commands:
            with self.assertRaisesRegex(RuntimeError, "Only threadsworks-dev-bot"):
                queue.claim_issue(1, {}, "a" * 40)
            commands.assert_not_called()

    def test_claim_is_atomic_and_rechecks_eligibility(self):
        base = "a" * 40
        approved = issue(1, ["dev-ready", "bug"])
        report = {"issues": queue.issue_queue([approved], [], set())}
        assignees = [{"login": queue.BOT}]

        def run_out(*args):
            if args[:3] == ("gh", "api", "user"):
                return queue.BOT
            if args[:2] == ("gh", "api"):
                return "true"
            if args[:2] == ("git", "status"):
                return ""
            if args[:2] == ("git", "rev-parse"):
                return base
            if args[:2] == ("git", "show"):
                return "{}"
            if args[:3] == ("gh", "issue", "view"):
                return json.dumps({**approved, "state": "OPEN", "assignees": assignees})
            if args[:2] == ("git", "commit-tree"):
                return "b" * 40
            raise AssertionError(args)

        with patch.object(queue, "_verify_origin"), patch.object(queue, "_run_out", side_effect=run_out),              patch.object(queue, "check_remote_stop_controls", return_value={"ok": True}),              patch.object(queue, "_remote_ref_sha", side_effect=lambda ref: base if ref == "refs/heads/main" else None),              patch.object(queue, "run") as commands:
            claim = queue.claim_issue(1, report, base)
            self.assertEqual(claim["branch"], "work/issue-1")
            commands.assert_called_once_with(
                "git", "push", "--force-with-lease=refs/heads/work/issue-1:", "origin",
                "b" * 40 + ":refs/heads/work/issue-1",
            )
            commands.reset_mock()
            assignees.clear()
            with self.assertRaisesRegex(RuntimeError, "must assign"):
                queue.claim_issue(1, report, base)
            commands.assert_not_called()


if __name__ == "__main__":
    unittest.main()
