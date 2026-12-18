"""Local mock model, bound only to loopback during the integration suite."""

import sys
from pathlib import Path
import json
import os
import tempfile
import uvicorn
from fastapi import FastAPI

sys.path.insert(0, str(Path.cwd()))
import agent

calls = 0


class Mock:
    def __init__(self, data):
        self.data = data

    def raise_for_status(self):
        pass

    def json(self):
        return self.data


def respond(*args, **kwargs):
    global calls
    calls += 1
    payload = kwargs["json"]
    if "tools" in payload:
        msg = {"tool_calls": [{"function": {"name": n}} for n in agent.NAMES]}
    elif "Classify" in payload["messages"][0]["content"]:
        msg = {"content": json.dumps({"intent": "help", "course": None})}
    else:
        msg = {
            "content": json.dumps(
                {
                    "decision": "paid",
                    "diagnosis": "Paid, enrolment missing",
                    "actions": ["enrol", "verify"],
                }
            )
        }
    return Mock(
        {
            "usage": {"prompt_tokens": 50, "completion_tokens": 45},
            "choices": [{"message": msg}],
        }
    )


if __name__ == "__main__":
    with tempfile.TemporaryDirectory() as tmp:
        os.environ.update(
            BUDGET_DB=tmp + "/test.sqlite",
            DAILY_USD="1",
            PROVIDER="openai",
            OPENAI_API_KEY="test",
            OPENAI_MODEL="mock",
            OPENAI_INPUT_USD_MTOK="1",
            OPENAI_OUTPUT_USD_MTOK="1",
        )
        agent.httpx.post = respond
        root = FastAPI()

        @root.get("/stats")
        def stats():
            return calls

        root.mount("/", agent.app)
        uvicorn.run(root, host="127.0.0.1", port=8769, log_level="error")
