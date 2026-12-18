# openJiuwen and JiuwenSwarm integration (planned, M3)

Avatar is designed to sit on top of the openJiuwen runtime for its **assistant** mode while staying
useful without it as a companion, coach or presenter.

## Agent adapter

- Use `openjiuwen.core.single_agent.ReActAgent` with a provider/model configured by the user.
- Observe/participate through rails; map `ConfirmInterruptRail` and `AskUserRail` interrupts to
  Avatar approval cards. Avatar shows the requested tool call, arguments summary and reason; the
  user approves, declines or answers. Avatar never auto-approves live runs.
- Reuse verified facts from the earlier runtime spike (callback ordering, interrupt result shapes,
  resume payloads). Those notes remain in `avatar-presence-archive/docs/decisions/0001-runtime-spike.md`.

## JiuwenSwarm bridge

- First stage: read-only session observation from `history.jsonl`, tolerant of truncation/rewrites.
- Second stage: start/monitor assistant tasks through a stable gateway contract, with approvals
  shown in Avatar and decisions enforced by JiuwenSwarm.

## Contract tests

Integration tests are optional in CI (skipped when `openjiuwen` is not installed) and use the real
runtime with a scripted model, matching the previous project's evidence standard: no fake runtime
claims.
