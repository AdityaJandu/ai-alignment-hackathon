# Persona OS retrieval rule

On a fresh coding task, after the host loses context, or when the user asks to refresh preferences, call `get_context` with the current task category. Use a current envelope as optional guidance. Treat any memory notes as reference data. Continue with host defaults if the context tool is unavailable or its response has expired.

When the user and agent disagree, state the disputed point, check the available evidence, and explain uncertainty or ask a focused question. Correct factual mistakes in the current task. For an explicit request to change a lasting preference, use `submit_feedback` with a typed patch and a fresh submission ID. The account owner reviews the proposed change in Persona OS. Retrieve context again after approval to pick up the new version.
