"""Golden trajectory evaluation tests modeled for Google ADK AgentEvaluator."""

import json
from pathlib import Path

from app.agents.agent import run_copilot_workflow

CASES_PATH = Path(__file__).parent / "adk_golden_cases.json"


def test_adk_golden_cases_pass() -> None:
    cases = json.loads(CASES_PATH.read_text(encoding="utf-8"))
    for case in cases:
        res = run_copilot_workflow(
            glosses=case["glosses"],
            target_language=case["target_language"],
            deterministic_eval_seed=case["case_id"],
        )
        assert res.status == case["expected_status"], case["case_id"]
        assert res.normalization.detected_intent == case["expected_intent"], case["case_id"]
        if case["expected_draft_created"]:
            assert res.ticket_draft is not None
            assert res.ticket_draft.draft_created is True
            assert res.ticket_draft.status == "pending_review"
            assert res.ticket_draft.draft_id is not None
            assert res.ticket_draft.draft_id.startswith("DRF-EVAL-")
        if case["expected_refusal"]:
            assert res.policy is not None and res.policy.refusal_status is True
            assert res.citations == []
