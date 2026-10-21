import { ZodError } from "zod";
import { ApiError, ERROR_CODES } from "@/lib/http";
import {
    revokeStravaAccess,
    stravaAccessToken,
    stravaActivityWrite,
    stravaEnvironment,
    stravaGet,
    stravaRecordPayload,
    stravaSession,
} from "@/lib/strava/strava";
import {
    STRAVA_API,
    STRAVA_CACHE_DAYS,
    STRAVA_CLIENT_ID,
    stravaSettings,
} from "@/lib/strava/strava-settings";
import { scoreStravaFights } from "@/lib/supabase/queries/strava-fights-supabase-query";
import {
    finishStravaWebhookEvent,
    listPendingStravaWebhookEvents,
    listStravaActivitiesNotSeenSince,
    listStravaDetailCandidates,
    listStravaFightRelists,
    listStravaStreamCandidates,
    listStravaUsersToStep,
    markStravaActivityRemoved,
    readStravaAppState,
    readStravaConnection,
    readStravaWebhookEvent,
    saveStravaActivities,
    saveStravaActivityExtras,
    saveStravaListing,
    saveStravaProfileRefreshed,
    saveStravaRecords,
    saveStravaSubscription,
    saveStravaSyncOutcome,
} from "@/lib/supabase/queries/strava-supabase-query";
import {
    stravaActivitySchema,
    stravaPushSubscriptionListSchema,
    stravaPushSubscriptionSchema,
    type StravaActivityRemovedReason,
    type StravaActivityWrite,
    type StravaRecordType,
} from "@/lib/types/strava/strava";

type StravaSession = NonNullable<Awaited<ReturnType<typeof stravaSession>>>;

const DAY_MS = 86_400_000;
/** Streams are requested without latlng: FitFight never stores GPS. */
const STRAVA_STREAM_KEYS =
    "time,distance,altitude,velocity_smooth,heartrate,cadence,watts,temp,moving,grade_smooth";

/** What last_error and an event's outcome record about a failure: a code or FitFight's own message, never a Strava body. */
export function stravaErrorCode(error: unknown): string {
    if (error instanceof ApiError) {
        return error.message.slice(0, 200);
    }
    if (error instanceof ZodError) {
        return "strava_payload_invalid";
    }
    return error instanceof Error ? error.name : "unknown";
}

function isPaused(error: unknown): boolean {
    return error instanceof ApiError && error.code === ERROR_CODES.rate_limited;
}

/**
 * Stores activities from a list (summaries) or from GET /activities/{id} (detail): the scrubbed raw
 * record and the normalized row. Activities of any other athlete are ignored, so a forged event can
 * never place someone else's activity in this person's Fights.
 */
async function saveStravaActivityPayloads(
    session: StravaSession,
    payloads: unknown[],
    detail: boolean,
): Promise<StravaActivityWrite[]> {
    const records = [];
    const writes = [];
    for (const raw of payloads) {
        const activity = stravaActivitySchema.parse(raw);
        if (activity.athlete.id !== session.athleteId) {
            continue;
        }
        const payload = stravaRecordPayload(raw);
        records.push({
            record_type: detail
                ? ("activity_detail" as const)
                : ("activity_summary" as const),
            record_key: String(activity.id),
            strava_activity_id: activity.id,
            payload,
        });
        writes.push(stravaActivityWrite(activity, payload, detail));
    }
    await saveStravaRecords(session.userId, session.sourceId, records);
    await saveStravaActivities(session.userId, session.sourceId, writes);
    return writes;
}

/**
 * Re-reads one activity. Only Strava's 404 removes it: the row stays, marked with `reason`. A 200 saves
 * the detail instead, so a forged or stale delete changes nothing.
 */
async function refetchStravaActivity(
    session: StravaSession,
    stravaActivityId: number,
    tier: 1 | 2 | 3,
    reason: StravaActivityRemovedReason,
): Promise<{ saved: StravaActivityWrite | null; removedStart: Date | null }> {
    const payload = await stravaGet(
        session,
        `/activities/${stravaActivityId}`,
        tier,
    );
    if (payload === null) {
        return {
            saved: null,
            removedStart: await markStravaActivityRemoved(
                session.userId,
                stravaActivityId,
                reason,
            ),
        };
    }
    const [saved] = await saveStravaActivityPayloads(session, [payload], true);
    return { saved: saved ?? null, removedStart: null };
}

/**
 * Lists the person's activities (all of them, or one Fight window), then re-reads each stored one the
 * listing did not return; a 404 marks it removed. Strava may return short pages before the end, so
 * only an empty page ends the listing. False when the deadline cut the pass short (nothing is swept).
 */
async function relistStravaActivities(
    session: StravaSession,
    window: { after: Date; before: Date } | null,
    tier: 2 | 3,
    deadline: number,
): Promise<boolean> {
    // A minute of margin: the database stamps last_seen_in_list_at with its own clock.
    const passStartedAt = new Date(Date.now() - 60_000);
    const range = window
        ? `after=${Math.floor(window.after.getTime() / 1000)}&before=${Math.floor(window.before.getTime() / 1000)}&`
        : "";
    for (let page = 1; ; page += 1) {
        if (Date.now() > deadline) {
            return false;
        }
        const list = await stravaGet(
            session,
            `/athlete/activities?${range}per_page=200&page=${page}`,
            tier,
        );
        if (!Array.isArray(list)) {
            throw new ApiError(
                502,
                ERROR_CODES.internal,
                "Strava sent an unexpected activity list",
            );
        }
        if (list.length === 0) {
            break;
        }
        await saveStravaActivityPayloads(session, list, false);
    }
    for (const stravaActivityId of await listStravaActivitiesNotSeenSince(
        session.userId,
        passStartedAt,
        window,
    )) {
        if (Date.now() > deadline) {
            return false;
        }
        await refetchStravaActivity(
            session,
            stravaActivityId,
            1,
            "missing_from_list",
        );
    }
    return true;
}

/**
 * One person's hourly work, cheapest-to-skip last: a revoke still owed, the first history listing (or
 * the daily relist), detail for recent and Fight activities, zones and streams, and the profile set
 * every 6 days. Records the outcome on the connection.
 */
export async function stepStravaUser(
    userId: string,
    deadline: number,
): Promise<void> {
    const connection = await readStravaConnection(userId);
    if (connection?.revoke_pending) {
        if (!(await revokeStravaAccess(userId))) {
            throw new ApiError(
                502,
                ERROR_CODES.internal,
                "Strava did not confirm the disconnect",
            );
        }
        return;
    }
    try {
        const session = await stravaSession(userId);
        if (!session) {
            return;
        }
        if (session.activitiesAllowed) {
            const { history_page: historyPage, history_listed_at: listedAt } =
                session.connection;
            if (historyPage !== null) {
                for (
                    let page = historyPage;
                    Date.now() <= deadline;
                    page += 1
                ) {
                    const list = await stravaGet(
                        session,
                        `/athlete/activities?per_page=200&page=${page}`,
                        4,
                    );
                    if (!Array.isArray(list)) {
                        throw new ApiError(
                            502,
                            ERROR_CODES.internal,
                            "Strava sent an unexpected activity list",
                        );
                    }
                    await saveStravaActivityPayloads(session, list, false);
                    await saveStravaListing(
                        userId,
                        list.length === 0 ? null : page + 1,
                    );
                    await scoreStravaFights({ userId, startDate: null });
                    if (list.length === 0) {
                        break;
                    }
                }
            } else if (!listedAt || listedAt.getTime() < Date.now() - DAY_MS) {
                if (await relistStravaActivities(session, null, 3, deadline)) {
                    await saveStravaListing(userId, null);
                    await scoreStravaFights({ userId, startDate: null });
                }
            }

            let fightDetail = false;
            for (const candidate of await listStravaDetailCandidates(
                userId,
                STRAVA_CACHE_DAYS,
            )) {
                if (Date.now() > deadline) {
                    break;
                }
                const { removedStart } = await refetchStravaActivity(
                    session,
                    candidate.strava_activity_id,
                    candidate.in_fight ? 2 : 3,
                    "deleted_on_strava",
                );
                fightDetail ||= candidate.in_fight || removedStart !== null;
            }
            if (fightDetail) {
                // Calories, best efforts and the Garmin device come with the detail.
                await scoreStravaFights({ userId, startDate: null });
            }

            for (const candidate of await listStravaStreamCandidates(
                userId,
                STRAVA_CACHE_DAYS,
            )) {
                if (Date.now() > deadline) {
                    break;
                }
                const id = candidate.strava_activity_id;
                const records = [];
                let zones: "fetched" | "unavailable" | null = null;
                if (candidate.zones) {
                    // Zones need the athlete's Strava subscription; without it Strava refuses.
                    const payload = await stravaGet(
                        session,
                        `/activities/${id}/zones`,
                        4,
                        [401, 402, 403, 404],
                    );
                    zones = payload === null ? "unavailable" : "fetched";
                    if (payload !== null) {
                        records.push(
                            stravaActivityRecord("activity_zones", id, payload),
                        );
                    }
                }
                if (candidate.streams) {
                    const payload = await stravaGet(
                        session,
                        `/activities/${id}/streams?keys=${STRAVA_STREAM_KEYS}&key_by_type=true`,
                        4,
                        [401, 403, 404],
                    );
                    if (payload !== null) {
                        records.push(
                            stravaActivityRecord(
                                "activity_streams",
                                id,
                                payload,
                            ),
                        );
                    }
                }
                await saveStravaRecords(userId, session.sourceId, records);
                await saveStravaActivityExtras(userId, id, {
                    zones,
                    streams: candidate.streams,
                });
            }
        }

        const refreshedAt = session.connection.profile_refreshed_at;
        if (
            (!refreshedAt || refreshedAt.getTime() < Date.now() - 6 * DAY_MS) &&
            Date.now() <= deadline
        ) {
            // Lists only: single routes and segments, their streams and GPX files are never fetched.
            const athleteKey = String(session.athleteId);
            const sources: {
                type: StravaRecordType;
                path: string;
                when: boolean;
            }[] = [
                { type: "athlete", path: "/athlete", when: true },
                {
                    type: "athlete_stats",
                    path: `/athletes/${athleteKey}/stats`,
                    when: true,
                },
                {
                    type: "athlete_zones",
                    path: "/athlete/zones",
                    when: session.profileReadAll,
                },
                {
                    type: "athlete_clubs",
                    path: "/athlete/clubs?per_page=200",
                    when: true,
                },
                {
                    type: "routes_list",
                    path: `/athletes/${athleteKey}/routes?per_page=200`,
                    when: true,
                },
                {
                    type: "starred_segments_list",
                    path: "/segments/starred?per_page=200",
                    when: true,
                },
            ];
            const records = [];
            const gearIds: string[] = [];
            for (const source of sources.filter((item) => item.when)) {
                const payload = await stravaGet(
                    session,
                    source.path,
                    4,
                    [401, 403, 404],
                );
                if (payload === null) {
                    continue;
                }
                const record = stravaRecordPayload(payload);
                records.push({
                    record_type: source.type,
                    record_key: athleteKey,
                    strava_activity_id: null,
                    payload: record,
                });
                if (source.type === "athlete" && !Array.isArray(record)) {
                    for (const list of [record.bikes, record.shoes]) {
                        for (const gear of Array.isArray(list) ? list : []) {
                            if (
                                gear !== null &&
                                typeof gear === "object" &&
                                !Array.isArray(gear) &&
                                typeof gear.id === "string"
                            ) {
                                gearIds.push(gear.id);
                            }
                        }
                    }
                }
            }
            for (const gearId of gearIds) {
                const payload = await stravaGet(
                    session,
                    `/gear/${encodeURIComponent(gearId)}`,
                    4,
                    [401, 403, 404],
                );
                if (payload !== null) {
                    records.push({
                        record_type: "gear" as const,
                        record_key: gearId,
                        strava_activity_id: null,
                        payload: stravaRecordPayload(payload),
                    });
                }
            }
            await saveStravaRecords(userId, session.sourceId, records);
            await saveStravaProfileRefreshed(userId, true);
        }
        await saveStravaSyncOutcome(userId, null);
    } catch (error) {
        // A paused run is not a failure: the person stays first in line for the next tick.
        if (!isPaused(error)) {
            await saveStravaSyncOutcome(userId, stravaErrorCode(error));
        }
        throw error;
    }
}

function stravaActivityRecord(
    type: "activity_zones" | "activity_streams",
    id: number,
    payload: unknown,
) {
    return {
        record_type: type,
        record_key: String(id),
        strava_activity_id: id,
        payload: stravaRecordPayload(payload),
    };
}

/**
 * Handles one stored push event. Activity create, update and delete re-read the activity (only a 404
 * removes it) and rescore. An athlete's `authorized: "false"` ends the connection only when Strava
 * also refuses a refresh. A paused read leaves the event pending for the hourly tick.
 */
export async function processStravaEvent(eventId: string): Promise<void> {
    const event = await readStravaWebhookEvent(eventId);
    if (!event || event.processed_at) {
        return;
    }
    let outcome: string;
    try {
        if (event.object_type === "athlete") {
            const connection = await readStravaConnection(event.user_id);
            if (!connection?.tokens_ciphertext || connection.disconnected_at) {
                outcome = "not_connected";
            } else if (event.updates.authorized === "false") {
                outcome = (await stravaAccessToken(
                    event.user_id,
                    true,
                    "strava_deauthorized",
                ))
                    ? "still_authorized"
                    : "deauthorized";
            } else {
                await saveStravaProfileRefreshed(event.user_id, false);
                outcome = "profile_stale";
            }
        } else {
            const session = await stravaSession(event.user_id);
            if (!session) {
                outcome = "not_connected";
            } else if (!session.activitiesAllowed) {
                outcome = "no_activity_scope";
            } else {
                const { saved, removedStart } = await refetchStravaActivity(
                    session,
                    event.object_id,
                    event.aspect_type === "delete" ? 1 : 2,
                    "deleted_on_strava",
                );
                if (saved) {
                    // An update can move the start, so it rescores every live Strava Fight of the person.
                    await scoreStravaFights({
                        userId: event.user_id,
                        startDate:
                            event.aspect_type === "create"
                                ? new Date(saved.start_date)
                                : null,
                    });
                    outcome =
                        event.aspect_type === "delete"
                            ? "still_on_strava"
                            : "saved";
                } else if (removedStart) {
                    await scoreStravaFights({
                        userId: event.user_id,
                        startDate: removedStart,
                    });
                    outcome = "removed";
                } else {
                    outcome = "not_found";
                }
            }
        }
    } catch (error) {
        if (!isPaused(error)) {
            await finishStravaWebhookEvent(
                eventId,
                `failed: ${stravaErrorCode(error)}`,
            );
        }
        throw error;
    }
    await finishStravaWebhookEvent(eventId, outcome);
}

/**
 * Keeps the Strava app's one push subscription on the server whose settings say `webhook: true`, and
 * deletes the one this server created once its setting turns false. Uses the app's client credentials.
 */
export async function ensureStravaSubscription(
    settings = stravaSettings(),
): Promise<"kept" | "created" | "deleted" | "elsewhere" | "none"> {
    const host = new URL(settings.origin).host;
    const state = await readStravaAppState();
    const environment = stravaEnvironment();
    const credentials = {
        client_id: String(STRAVA_CLIENT_ID),
        client_secret: environment.clientSecret,
    };
    const upstreamError = (response: Response) =>
        new ApiError(
            502,
            ERROR_CODES.internal,
            `Strava push subscription request returned ${response.status}`,
            {
                upstream: { status: response.status },
            },
        );
    if (settings.webhook) {
        if (state.webhook_subscription_id !== null) {
            return "kept";
        }
        const listed = await fetch(
            `${STRAVA_API}/push_subscriptions?${new URLSearchParams(credentials)}`,
            {
                signal: AbortSignal.timeout(30_000),
            },
        );
        if (!listed.ok) {
            throw upstreamError(listed);
        }
        const existing = stravaPushSubscriptionListSchema.parse(
            await listed.json(),
        );
        if (existing.length > 0) {
            // Strava allows one subscription per app. Adopt ours; leave another server's alone.
            const ours = existing.find(
                (subscription) =>
                    subscription.callback_url !== undefined &&
                    URL.canParse(subscription.callback_url) &&
                    new URL(subscription.callback_url).host === host,
            );
            if (!ours) {
                return "elsewhere";
            }
            await saveStravaSubscription({ id: ours.id, host });
            return "kept";
        }
        // NOTE: Strava calls the GET handshake on this URL before it answers this POST.
        const created = await fetch(`${STRAVA_API}/push_subscriptions`, {
            method: "POST",
            signal: AbortSignal.timeout(30_000),
            headers: { "Content-Type": "application/x-www-form-urlencoded" },
            body: new URLSearchParams({
                ...credentials,
                callback_url: `${settings.origin}/api/strava/webhook/${environment.webhookSecret}`,
                verify_token: environment.webhookSecret,
            }),
        });
        if (!created.ok) {
            throw upstreamError(created);
        }
        const subscription = stravaPushSubscriptionSchema.parse(
            await created.json(),
        );
        await saveStravaSubscription({ id: subscription.id, host });
        return "created";
    }
    if (
        state.webhook_subscription_id === null ||
        state.webhook_callback_host !== host
    ) {
        return "none";
    }
    const deleted = await fetch(
        `${STRAVA_API}/push_subscriptions/${state.webhook_subscription_id}?${new URLSearchParams(credentials)}`,
        { method: "DELETE", signal: AbortSignal.timeout(30_000) },
    );
    if (!deleted.ok && deleted.status !== 404) {
        throw upstreamError(deleted);
    }
    await saveStravaSubscription(null);
    return "deleted";
}

/**
 * The hourly Strava work until `deadline` (epoch milliseconds), most urgent first: the push
 * subscription, events the webhook could not finish (deletions first by age), Fight relists (awaiting
 * Fights every hour, live ones every 6 hours), then each person, longest-waiting first. A 429 or a
 * spent read budget stops the run without waiting. Returns counts only: the hourly job's log is public.
 */
export async function stepStravaUsers(
    deadline: number,
    now: Date = new Date(),
) {
    const result = {
        webhook: "off",
        events: 0,
        fights: 0,
        users: 0,
        stepped: 0,
        failed: 0,
        paused: false,
    };
    // No Strava app exists yet, so no connection can exist either.
    if (STRAVA_CLIENT_ID === 0) {
        return result;
    }
    try {
        result.webhook = await ensureStravaSubscription();
    } catch (error) {
        // Retried next hour; the rest of the run does not need the subscription.
        result.webhook = `failed: ${stravaErrorCode(error)}`;
    }

    for (const eventId of await listPendingStravaWebhookEvents()) {
        if (Date.now() > deadline) {
            return result;
        }
        try {
            await processStravaEvent(eventId);
            result.events += 1;
        } catch (error) {
            if (isPaused(error)) {
                result.paused = true;
                return result;
            }
            result.failed += 1;
        }
    }

    const fights = new Map<
        string,
        Awaited<ReturnType<typeof listStravaFightRelists>>
    >();
    for (const member of await listStravaFightRelists(
        now.getUTCHours() % 6 === 0,
    )) {
        fights.set(member.fight_id, [
            ...(fights.get(member.fight_id) ?? []),
            member,
        ]);
    }
    const sessions = new Map<string, StravaSession | null>();
    for (const [fightId, members] of fights) {
        if (Date.now() > deadline) {
            return result;
        }
        try {
            for (const member of members) {
                if (!sessions.has(member.user_id)) {
                    sessions.set(
                        member.user_id,
                        await stravaSession(member.user_id),
                    );
                }
                const session = sessions.get(member.user_id);
                if (session?.activitiesAllowed) {
                    await relistStravaActivities(
                        session,
                        {
                            after: new Date(
                                member.starts_at.getTime() - DAY_MS,
                            ),
                            before: member.ends_at,
                        },
                        2,
                        deadline,
                    );
                }
            }
            await scoreStravaFights({ fightId });
            result.fights += 1;
        } catch (error) {
            if (isPaused(error)) {
                result.paused = true;
                return result;
            }
            result.failed += 1;
        }
    }

    const userIds = await listStravaUsersToStep();
    result.users = userIds.length;
    for (const userId of userIds) {
        if (Date.now() > deadline) {
            break;
        }
        try {
            await stepStravaUser(userId, deadline);
            result.stepped += 1;
        } catch (error) {
            if (isPaused(error)) {
                result.paused = true;
                break;
            }
            // stepStravaUser saved the error on the connection; one person's failure skips only them.
            result.failed += 1;
        }
    }
    return result;
}
