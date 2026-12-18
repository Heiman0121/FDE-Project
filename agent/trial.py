"""Isolated local CLI adapter for explicitly requested paid benchmark trials."""

import json, sys
from agent import Provider, Investigation, investigate, extract

data = json.load(sys.stdin)
provider = Provider(sys.argv[1])
try:
    if data.get("image"):
        answer = extract(data["image"], provider)
        print(json.dumps(dict(receipt=answer.model_dump(), trace=provider.trace)))
    else:
        print(json.dumps(investigate(Investigation(**data), provider)))
except Exception as exc:
    print(json.dumps(dict(error=type(exc).__name__, trace=provider.trace)))
