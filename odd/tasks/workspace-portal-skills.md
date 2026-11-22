# Workspace and institutional portal skills
First slice accepted by the user. Scheduling, Gmail, and the board are deferred.

## Specs

- S1: “trabajar con el workspace google”
- S2: “una skill o agente para interactuar con plataformas de interes del usuario, en nuestro caso por ahora seria: hermes unal, portal sia unal, cvlac minciencias, gruplac minciencias, sigp, secop, mga”
- S3: “revisa que la memoria de trabajo tipo engram este funcionando con gentle dot”

## Tasks

- T1 [blocked] S1 — Inline: manual read-only Calendar and Tasks skill authored; both CLIs discover it. Live check awaits an approved OAuth connector. Skill commit: `a1cf974`.
- T2 [done] S2 — Inline: portal guide authored and discovered by both CLIs; published SECOP query returned 25 valid rows. Skill commit: `a1cf974`.
- T3 [blocked] S3 — Inline: no in-repository Desktop binary verified; Tauri single-instance forwarding prevents treating a second launch as isolated. Needs an authorized Desktop binary and a controlled shutdown/relaunch or an isolated app instance.

## Log

- L1: “ahora, revisa si puedes crear skills o subagentes para configurar el acceso a plataformas de interes y revisa que la memoria de trabajo tipo engram este funcionando con gentle dot. quiero construir skills o agentes para: 1) trabajar con el workspace google, y que se pueda generar un analisis diario, a las 8, a las 12, a las 5, para ver nuevas tareas, y que si el usuairo lo desea lance un tablero de control, tipo react flow, con las tareas pendientes y sugerencias de trabajo. 2) una skill o agente para interactuar con plataformas de interes del usuario, en nuestro caso por ahora seria: hermes unal, portal sia unal, cvlac minciencias, gruplac minciencias, sigp, secop, mga”
- L2: “si” in response to “¿Confirmas que empiece con dos skills de proyecto —un resumen manual de Calendar y Tasks, y una guía de portales con SECOP como primera consulta automatizada— más la prueba de persistencia de Engram en Gentle Dot Desktop?”
- L3: Slice `a1cf974^..a1cf974` contains the 113-line skills unit on top of 27 pre-existing local commits. Use this range for review, not the accumulated diff against origin/main. No push or merge. Native assessment unavailable (`package-local-binary-missing`).
