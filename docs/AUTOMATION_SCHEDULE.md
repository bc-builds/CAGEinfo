# Data automation schedules

All local times use Europe/Madrid (including daylight saving changes).

| Job | Schedule | Trigger |
| --- | --- | --- |
| Events, results, rankings, fighter records and statistics | 08:00 and 14:00 | cron-job.org (8620496, 8625854) and GitHub schedule backup, `ufc-events.yml` |
| Conditional post-event retry | 10:10 and 12:10 (allowed window 10:00–14:00) | cron-job.org (8942435), GitHub schedule backup at 10:07–13:07 and completed rumor runs, `morning-retry.yml` |
| Data health check | 09:45 and 15:45, plus every 3 hours at minute 43 | cron-job.org (8942437) and GitHub schedule backup, `data-health.yml` |
| Encrypted backup of accounts and Pick'em | Every day 11:23 UTC (GitHub schedule), plus Sundays 04:23 from cron-job.org (8949663) | `backup.yml`; the server also keeps 7 daily copies in `/var/data/backups` |
| Uptime check (opens an issue if the site does not answer, closes it on recovery) | Every 5 minutes | GitHub schedule, `uptime.yml` |
| Weekly review of errors, data and backups | Mondays 08:32 | Claude Code scheduled task, reports to the owner |
| Site uptime check | Every 15 minutes | cron-job.org (8942439) requests `/api/health/full` (database readable and writable, at least 50 MB free on the data disk) and emails on failure |
| Fight videos (YouTube) | After each events sync (at most once every 6 hours) and a GitHub schedule backup at 06:37 UTC | `fight-videos.yml` (`workflow_run` on «Actualizar eventos UFC») |
| Eurosport summaries | Every 5 minutes during the 4 days after each official card | The Render server itself (`recent_summaries.py`) |
| Rumors and official confirmations | Every hour, minute 0 (paused while TwitterAPI.io is inactive) | cron-job.org (8616997, disabled) and GitHub backup, `rumor-sync.yml` |

cron-job.org is the primary trigger for the events workflow: GitHub's native
schedule often fires hours late or not at all on this repository (in November
2026 the 08:00 slot never ran). Its jobs 8620496 and 8625854 call the
`workflow_dispatch` endpoint with a fine-grained GitHub token limited to this
repository and the Actions read/write permission. The current token (since 25 November 2026) has no
expiry date; if it is ever revoked or replaced, the
jobs fail with HTTP 401: create a new one with the same scope and replace the
`Authorization: Bearer …` header in every dispatch job. The native schedule stays as a
backup; the workflow's concurrency group prevents overlapping runs.

Every cron-job.org job emails its owner on failure, so an expired token (HTTP
401) or a site outage is noticed the same day. The dispatch jobs share the same
token; renew it in jobs 8620496, 8625854, 8942435, 8942437 and 8949663.

The legacy fighter dispatch (8620521) was disabled on 25 November 2026: the
workflow skipped it without `full_refresh`, and records are already refreshed in
the events workflow. Manual and configured push triggers remain. The health
check warns if Actions has no scheduled or dispatched run recorded since the
latest Madrid slot after a 90-minute grace period. It reports queued runs,
failed attempts and partial data separately; a push run does not prove the schedule.
The main sync publishes every source together in one commit, including the
recorded status of any failed source. A source failure does not block the other
sync stages; it is reported as a workflow failure after publishing the valid data.

Rumors retain their hourly guard against repeat paid searches. If retaining the
external rumors trigger, its GitHub credential must be kept valid.

Fighter updates run after the cards in the same workflow. They require a completed
card and a result for each selected bout, without a 24-hour wait. Cards from the
last 14 days are checked again even when processed; unchanged records no longer
block statistics. Full manual refresh uses full_refresh=true in fighter-records.yml.
Only registered fighters are updated. The ten main-card fighters for 10 October
2026 are covered by tests/test-october-10-card.mjs; preliminary participants are updated only when they already have a registered profile. Cards now include all available sections.

Rumor searches overlap the configured last 24 hours even after a successful hourly search, to recover delayed search indexing. The same-hour guard and maximum three paid pages remain. Keywords include possible/potential/rumored/booked/matchup. Logs and the separate accounting ledger retain collection counts and query time bounds, with no post texts or credentials. HTTP-200 provider error payloads do not advance the public search time. An empty response is distinguished from candidates rejected by the publication filter.

The public “Estado de los datos” panel checks the saved feeds every five minutes.
It labels rumor snapshots older than 90 minutes and daily snapshots older than
20 hours as delayed, and reports pending fighter/photo failures separately.
These are freshness checks, not a claim that a workflow succeeded or the upstream
source changed. A feed request failure is displayed as unable to check; previous
consultation dates remain visible. Rumor runs publish received-post and added-group
counts without exposing post bodies, API keys or accounting data.

## Resultados anulados

`overturned-results.yml` compara los días 3 y 4 de cada mes los resultados de los últimos 400 días con los de ESPN
(`scripts/review-overturned-results.py`); el segundo día repite la revisión por si el primero había una velada en curso.
Las veladas de los últimos 15 días quedan para la actualización diaria.

- Una victoria que ESPN da como anulada o empate se corrige sola en la cartelera, el historial y `recovered-bouts.json`.
- Un ganador distinto no se cambia: se abre una incidencia «resultados por revisar», una sola vez por diferencia.
- Más de seis correcciones a la vez se consideran un fallo de la fuente: solo se avisa.

Para verlo sin cambiar nada: «Revisar bonos de veladas» con la entrada `--overturned 400`.

## Luchadores fallecidos

`review-deceased.yml` busca los días 8 y 9 de cada mes (06:11 UTC) qué luchadores del catálogo tienen fecha de
fallecimiento en Wikidata o Wikipedia y no están en `assets/js/fighter-memorial.js` (`scripts/review-deceased.py`). El
segundo día repite la revisión por si una fuente no respondió.

- No cambia nada: la coincidencia es por nombre, así que abre una incidencia «fallecidos por revisar», una sola vez por luchador.
- Descarta a quien no puede ser: otra edad, un combate en UFC posterior o un artículo que no habla de un luchador.

Para verlo sin abrir incidencia: «Revisar bonos de veladas» con la entrada `--deceased --only wikidata` (o `names`, `fighter`).

## Récords de quienes dejaron la UFC

`second-records.yml` compara los días 5 y 6 de cada mes el récord de los luchadores de temporadas pasadas con el de ESPN
(`scripts/sync-second-records.py`) y guarda en `second-records.json` los que ESPN lleva más al día. Las reglas están en
[FIGHTER_RECORDS.md](FIGHTER_RECORDS.md). Si se leen menos del 90 % de los récords, no se guarda nada.

Para verlo sin cambiar nada: «Revisar bonos de veladas» con la entrada `--missing second-records`.
