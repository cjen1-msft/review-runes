---
name: explain-code
description: Use when asked to explain how code works or what changed in a diff. Create a guided walkthrough.
---

Choose by the reader's question, not by whether the checkout has changes.
Read the matching guide relative to this skill before drafting.

| Reader wants | Use | What an arrow means |
| --- | --- | --- |
| What changed? "Just for the diff" | [Behaviour diff](diff.md) | A step within one version |
| What moved, or runs in a different order? What now calls what, when? | [Control flow diff](control-flow-diff.md) | Next step, call or return within one version |
| What states are possible? Can it retry or roll back? | [State machine](states.md) | An event changes or retains state |
| How does this happen? Who calls this? | [Code flow or call graph](flow.md) | Execution order or caller to callee, not both |
| Just open the viewer | `/explain-code-view` only | No diagram needed |

1. **Draft immediately.** Use `/explain-code-view` for the viewer and DOT
   linking format. Start with one useful diagram, not exhaustive coverage.
   If another question needs different arrows, give it a separate view.
2. **Share before reviewing.** Aim for a usable link in under a minute.
   Send the URL, diagram title and first click as soon as it's live.
   Tell the reader they can start now. Continue without waiting for a reply.
3. **Improve in place.** Invoke `/user-story-review` on the rendered diagram.
   Ask a reader to answer the original question from the diagram alone.
   Compare their account with the code, then verify the links. Use position
   for reading order and visible arrows for the relationship in the table.
   Edit the same DOT file to hot-reload. Leave review marks untouched.
