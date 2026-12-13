import type { Sql } from "postgres";
import { isFitFightAdmin } from "@/lib/admin/is-fitfight-admin";
import { ApiError, ERROR_CODES } from "@/lib/http";
import { createDatabaseClient } from "@/lib/supabase/postgres";
import type {
    BlockFeedAuthorResponse,
    CreateFeedPostsRequest,
    CreateFightPostRequest,
    FeedAudience,
    FeedPeopleResponse,
    FightPost,
    FightPostBatchResponse,
    FightPostListResponse,
    FightPostReaction,
    FightPostResponse,
    FightPostTag,
    ListFeedPeopleQuery,
    ListFightPostsQuery,
    ReportFightPostRequest,
    ReportFightPostResponse,
    UpdateFightPostRequest,
} from "@/lib/types/feed/fight-post";
import { companionIdSchema } from "@/lib/types/companions/companion";
import type { AvatarMediaColumns } from "@/lib/types/media/media";
import { readAdminViewer } from "./auth-supabase-query";
import {
    eligibleMentionUserIds,
    enqueueFightFeedPostNotifications,
    enqueueMentionNotifications,
    mentionHandlesFromBody,
} from "./feed-social-notifications-supabase-query";
import { endFriendFight } from "./friend-fights-supabase-query";
import {
    isoUtc,
    loadReadyMedia,
    mapAvatar,
    mapMedia,
    signMediaUrls,
    type MediaRow,
} from "./media-supabase-query";

const POST_LIMIT_PER_DAY = 20;

export type VisibleFightPost = {
    id: string;
    audience: FeedAudience;
    fight_id: string | null;
    author_id: string;
    app_wide: boolean;
    to_friends: boolean;
};

type PostRow = AvatarMediaColumns & {
    id: string;
    audience: FeedAudience;
    fight_id: string | null;
    fight_name: string;
    broadcast: boolean;
    to_friends: boolean;
    body: string;
    created_at: Date | string;
    author_id: string;
    author_handle: string;
    author_display_name: string;
    author_companion_id: string | null;
    author_companion_image_url: string | null;
};

type AttachmentRow = MediaRow & { post_id: string };

type TagRow = {
    post_id: string;
    user_id: string;
    handle: string;
    display_name: string;
};

type ReactionRow = {
    post_id: string;
    emoji: string;
    count: number;
    mine: boolean;
};

type CountRow = {
    post_id: string;
    n: number;
};

export function cursorStamp(value: Date | string): string {
    return value instanceof Date ? value.toISOString() : value;
}

export function parseCursor(
    cursor: string | undefined,
): { createdAt: string; id: string } | null {
    if (!cursor) return null;
    const separator = cursor.lastIndexOf("|");
    if (separator <= 0) {
        throw new ApiError(400, ERROR_CODES.validation, "cursor is invalid");
    }
    const createdAt = cursor.slice(0, separator);
    const id = cursor.slice(separator + 1);
    if (
        !Number.isFinite(Date.parse(createdAt)) ||
        !/^[0-9a-f-]{36}$/i.test(id)
    ) {
        throw new ApiError(400, ERROR_CODES.validation, "cursor is invalid");
    }
    return { createdAt, id };
}

async function requireRosterMember(
    userId: string,
    fightId: string,
    database: Sql,
): Promise<void> {
    const [member] = await database<{ state: string }[]>`
        select state
        from public.fight_members
        where fight_id = ${fightId}
            and user_id = ${userId}
            and state in ('accepted', 'deferred')
    `;
    if (!member) {
        throw new ApiError(
            403,
            ERROR_CODES.forbidden,
            "Join this fight to see its posts",
        );
    }
}

/**
 * The asked fights the user plays in, in the asked order. Builds before 1.3.0 also send ended rounds the user was
 * only invited to, so callers skip the rest instead of refusing the whole request.
 */
async function joinedFightIds(
    userId: string,
    fightIds: string[],
    database: Sql,
): Promise<string[]> {
    if (fightIds.length === 0) return [];
    const rows = await database<{ fight_id: string }[]>`
        select fight_id
        from public.fight_members
        where user_id = ${userId}
            and state in ('accepted', 'deferred')
            and fight_id in ${database(fightIds)}
    `;
    // Postgres answers in lowercase; the iPhone app sends uppercase UUIDs.
    const joined = new Set(rows.map((row) => row.fight_id.toLowerCase()));
    return fightIds.filter((fightId) => joined.has(fightId.toLowerCase()));
}

export async function loadVisiblePost(
    userId: string,
    postId: string,
    database: Sql = createDatabaseClient(),
): Promise<VisibleFightPost> {
    const [post] = await database<VisibleFightPost[]>`
        select id, audience::text as audience, fight_id, author_id, app_wide, to_friends
        from public.fight_posts
        where id = ${postId}
    `;
    if (!post) {
        throw new ApiError(404, ERROR_CODES.not_found, "Post not found");
    }
    if (post.app_wide) {
        return post;
    }
    if (post.to_friends) {
        if (post.author_id === userId) return post;
        const [friend] = await database<{ ok: boolean }[]>`
            select exists (
                select 1
                from private.profile_friendships as friendship
                where friendship.user_low = least(${userId}::uuid, ${post.author_id}::uuid)
                    and friendship.user_high = greatest(${userId}::uuid, ${post.author_id}::uuid)
                    and friendship.state = 'accepted'
            )
            -- A Bugs & requests hide keeps the friendship, so it has to hide friends posts here.
            and not exists (
                select 1 from (
                    select blocker_id, blocked_id from private.profile_blocks
                    union all select blocker_id, blocked_id from private.feed_blocks
                    union all select blocker_id, blocked_id from private.feedback_blocks
                ) as blocked
                where (blocked.blocker_id = ${post.author_id} and blocked.blocked_id = ${userId})
                    or (blocked.blocker_id = ${userId} and blocked.blocked_id = ${post.author_id})
            ) as ok
        `;
        if (friend?.ok) return post;
        // A friends-only post has no fight, so nobody else may see it.
        if (post.audience === "main") {
            throw new ApiError(
                403,
                ERROR_CODES.forbidden,
                "You cannot see that post",
            );
        }
    }
    if (post.audience === "main") {
        if (post.author_id === userId) return post;
        const [shared] = await database<{ ok: boolean }[]>`
            select exists (
                select 1
                from public.fight_members as me
                join public.fight_members as them
                    on them.fight_id = me.fight_id
                join public.fights as shared
                    on shared.id = me.fight_id
                where me.user_id = ${userId}
                    and them.user_id = ${post.author_id}
                    and me.state in ('accepted', 'deferred')
                    and them.state in ('accepted', 'deferred')
                    and shared.host_id is null
            ) as ok
        `;
        if (!shared?.ok) {
            throw new ApiError(
                403,
                ERROR_CODES.forbidden,
                "You cannot see that post",
            );
        }
        return post;
    }
    if (post.audience === "fight") {
        const [member] = await database<{ state: string }[]>`
            select membership.state
            from public.fight_members as membership
            where membership.user_id = ${userId}
                and membership.state in ('accepted', 'deferred')
                and (
                    membership.fight_id = ${post.fight_id}
                    or exists (
                        select 1
                        from public.fights as posted
                        join public.fights as sibling
                            on sibling.series_id = posted.series_id
                        where posted.id = ${post.fight_id}
                            and posted.series_id is not null
                            and sibling.id = membership.fight_id
                    )
                    or exists (
                        select 1
                        from public.fight_post_channels as channel
                        join public.fights as posted
                            on posted.id = channel.fight_id
                        where channel.post_id = ${post.id}
                            and (
                                membership.fight_id = channel.fight_id
                                or (
                                    posted.series_id is not null
                                    and exists (
                                        select 1 from public.fights as sibling
                                        where sibling.series_id = posted.series_id
                                            and sibling.id = membership.fight_id
                                    )
                                )
                            )
                    )
                )
            limit 1
        `;
        if (!member) {
            throw new ApiError(
                403,
                ERROR_CODES.forbidden,
                "Join this fight to see its posts",
            );
        }
        return post;
    }
    const _exhaustive: never = post.audience;
    throw new ApiError(
        500,
        ERROR_CODES.internal,
        `Unhandled audience ${_exhaustive}`,
    );
}

async function mapPosts(
    userId: string,
    rows: PostRow[],
    database: Sql,
): Promise<FightPost[]> {
    if (rows.length === 0) return [];
    const postIds = rows.map((row) => row.id);
    const attachments = await database<AttachmentRow[]>`
        select
            attachment.post_id,
            media.id, media.owner_id, media.kind::text as kind, media.purpose::text as purpose,
            media.status::text as status, media.object_path, media.original_filename,
            media.content_type, media.byte_size::text, media.width, media.height,
            media.duration_ms, media.sha256, media.created_at
        from public.fight_post_media as attachment
        join public.media_objects as media on media.id = attachment.media_id
        where attachment.post_id in ${database(postIds)}
        order by attachment.post_id, attachment.sort, media.id
    `;
    const tags = await database<TagRow[]>`
        select tag.post_id, tag.user_id, profile.handle, profile.display_name
        from public.fight_post_tags as tag
        join public.profiles as profile
            on profile.id = tag.user_id and profile.deleted_at is null
        where tag.post_id in ${database(postIds)}
        order by profile.handle
    `;
    const reactions = await database<ReactionRow[]>`
        select
            reaction.post_id,
            reaction.emoji,
            count(*)::int as count,
            bool_or(reaction.user_id = ${userId}) as mine
        from public.fight_post_reactions as reaction
        where reaction.post_id in ${database(postIds)}
        group by reaction.post_id, reaction.emoji
        order by count(*) desc, reaction.emoji
    `;
    const comments = await database<CountRow[]>`
        select comment.post_id, count(*)::int as n
        from public.fight_post_comments as comment
        where comment.post_id in ${database(postIds)}
            and not exists (
                select 1 from private.feed_blocks as blocked
                where blocked.blocker_id = ${userId} and blocked.blocked_id = comment.author_id
            )
        group by comment.post_id
    `;
    const urls = await signMediaUrls([
        ...rows.flatMap((row) =>
            row.avatar_object_path ? [row.avatar_object_path] : [],
        ),
        ...attachments.map((attachment) => attachment.object_path),
    ]);

    const tagsByPost = new Map<string, FightPostTag[]>();
    for (const tag of tags) {
        const list = tagsByPost.get(tag.post_id) ?? [];
        list.push({
            user_id: tag.user_id,
            handle: tag.handle,
            display_name: tag.display_name,
        });
        tagsByPost.set(tag.post_id, list);
    }
    const reactionsByPost = new Map<string, FightPostReaction[]>();
    for (const reaction of reactions) {
        const list = reactionsByPost.get(reaction.post_id) ?? [];
        list.push({
            emoji: reaction.emoji,
            count: reaction.count,
            mine: reaction.mine,
        });
        reactionsByPost.set(reaction.post_id, list);
    }
    const commentCount = new Map(comments.map((row) => [row.post_id, row.n]));
    const channelRows = await database<
        { post_id: string; fight_id: string; name: string }[]
    >`
        select channel.post_id, channel.fight_id, coalesce(fight.name, '') as name
        from public.fight_post_channels as channel
        join public.fights as fight on fight.id = channel.fight_id
        where channel.post_id in ${database(postIds)}
            and (
                exists (
                    select 1 from public.fight_posts as posted
                    where posted.id = channel.post_id and posted.author_id = ${userId}
                )
                or exists (
                    select 1
                    from public.fight_members as membership
                    where membership.user_id = ${userId}
                        and membership.state in ('accepted', 'deferred')
                        and (
                            membership.fight_id = channel.fight_id
                            or exists (
                                select 1
                                from public.fights as posted
                                join public.fights as sibling
                                    on sibling.series_id = posted.series_id
                                where posted.id = channel.fight_id
                                    and posted.series_id is not null
                                    and sibling.id = membership.fight_id
                            )
                        )
                )
            )
        order by fight.name, channel.fight_id
    `;
    const channelsByPost = new Map<
        string,
        { fight_id: string; name: string }[]
    >();
    for (const channel of channelRows) {
        const list = channelsByPost.get(channel.post_id) ?? [];
        list.push({ fight_id: channel.fight_id, name: channel.name });
        channelsByPost.set(channel.post_id, list);
    }

    return rows.map((row) => {
        const channels = channelsByPost.get(row.id) ?? [];
        // A friend outside the post's fights sees it as friends-only and learns nothing about them.
        const outsider =
            row.to_friends && row.author_id !== userId && channels.length === 0;
        return {
            id: row.id,
            audience: outsider ? "main" : row.audience,
            fight_id: channels[0]?.fight_id ?? (outsider ? null : row.fight_id),
            fight_name: row.broadcast
                ? "Public"
                : channels[0]?.name || (outsider ? "" : row.fight_name),
            broadcast: row.broadcast,
            to_friends: row.to_friends,
            channels,
            body: row.body,
            created_at: isoUtc(row.created_at),
            mine: row.author_id === userId,
            author: {
                user_id: row.author_id,
                handle: row.author_handle,
                display_name: row.author_display_name,
                avatar: mapAvatar(row, row.author_id, urls),
                companion_id: companionIdSchema
                    .nullable()
                    .parse(row.author_companion_id),
                ...(row.author_companion_id === "custom" && row.author_companion_image_url ? { companion_image_url: row.author_companion_image_url } : {}),
            },
            media: attachments
                .filter((attachment) => attachment.post_id === row.id)
                .map((attachment) =>
                    mapMedia(attachment, urls.get(attachment.object_path) ?? null),
                ),
            tags: tagsByPost.get(row.id) ?? [],
            reactions: reactionsByPost.get(row.id) ?? [],
            comment_count: commentCount.get(row.id) ?? 0,
        };
    });
}

export async function listFightPosts(
    userId: string,
    fightId: string | undefined,
    query: ListFightPostsQuery,
    database: Sql = createDatabaseClient(),
): Promise<FightPostListResponse> {
    if (fightId) {
        await requireRosterMember(userId, fightId, database);
    }
    const cursor = parseCursor(query.cursor);
    const includeMainAudience =
        !fightId && (query.scope === "main" || query.scope === "all");
    const includeSharedFightFeed = !fightId && query.scope !== "main";
    const rows = cursor
        ? await database<PostRow[]>`
                select
                    post.id, post.audience::text as audience, post.fight_id, post.broadcast, post.to_friends,
                    coalesce(fight.name, '') as fight_name, post.body,
                    to_char(post.created_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') as created_at,
                    post.author_id, profile.handle as author_handle, profile.display_name as author_display_name,
                    profile.companion_id as author_companion_id,
                    profile.companion_image_url as author_companion_image_url,
                    avatar.id as avatar_id, avatar.kind::text as avatar_kind, avatar.purpose::text as avatar_purpose,
                    avatar.status::text as avatar_status, avatar.object_path as avatar_object_path,
                    avatar.original_filename as avatar_original_filename, avatar.content_type as avatar_content_type,
                    avatar.byte_size::text as avatar_byte_size, avatar.width as avatar_width,
                    avatar.height as avatar_height, avatar.duration_ms as avatar_duration_ms,
                    avatar.sha256 as avatar_sha256, avatar.created_at as avatar_created_at
                from public.fight_posts as post
                left join public.fights as fight on fight.id = post.fight_id
                join public.profiles as profile
                    on profile.id = post.author_id and profile.deleted_at is null
                left join public.media_objects as avatar
                    on avatar.id = profile.avatar_media_id and avatar.status = 'ready'
                where not exists (
                        select 1 from private.feed_blocks as blocked
                        where blocked.blocker_id = ${userId} and blocked.blocked_id = post.author_id
                    )
                    and (post.created_at, post.id) < (coalesce(
                        (select anchor.created_at from public.fight_posts anchor where anchor.id = ${cursor.id}::uuid),
                        ${cursor.createdAt}::text::timestamptz
                    ), ${cursor.id}::uuid)
                    and (
                        (
                            ${fightId ?? null}::uuid is not null
                            and (
                                exists (
                                    select 1
                                    from public.fight_post_channels as channel
                                    join public.fights as posted
                                        on posted.id = channel.fight_id
                                    where channel.post_id = post.id
                                        and (
                                            channel.fight_id = ${fightId ?? null}
                                            or (
                                                posted.series_id is not null
                                                and posted.series_id = (
                                                    select viewed.series_id from public.fights as viewed where viewed.id = ${fightId ?? null}
                                                )
                                            )
                                        )
                                )
                                or (
                                    post.audience = 'fight'
                                    and (
                                        post.fight_id = ${fightId ?? null}
                                        or (
                                            fight.series_id is not null
                                            and fight.series_id = (
                                                select viewed.series_id from public.fights as viewed where viewed.id = ${fightId ?? null}
                                            )
                                        )
                                    )
                                )
                            )
                        )
                        or (
                            ${fightId ?? null}::uuid is null
                            and ${includeMainAudience}::boolean
                            and post.audience = 'main'
                            and not post.to_friends
                            and (
                                post.author_id = ${userId}
                                or exists (
                                    select 1
                                    from public.fight_members as me
                                    join public.fight_members as them
                                        on them.fight_id = me.fight_id
                                    join public.fights as shared
                                        on shared.id = me.fight_id
                                    where me.user_id = ${userId}
                                        and them.user_id = post.author_id
                                        and me.state in ('accepted', 'deferred')
                                        and them.state in ('accepted', 'deferred')
                                        and shared.host_id is null
                                )
                            )
                        )
                        or (
                            ${fightId ?? null}::uuid is null
                            and ${includeSharedFightFeed}::boolean
                            and exists (
                                select 1
                                from public.fight_members as membership
                                join public.fights as joined
                                    on joined.id = membership.fight_id
                                where membership.user_id = ${userId}
                                    and membership.state in ('accepted', 'deferred')
                                    and joined.host_id is distinct from ${userId}::uuid
                                    and (
                                        (
                                            post.audience = 'fight'
                                            and (
                                                membership.fight_id = post.fight_id
                                                or (
                                                    fight.series_id is not null
                                                    and exists (
                                                        select 1 from public.fights as sibling
                                                        where sibling.series_id = fight.series_id
                                                            and sibling.id = membership.fight_id
                                                    )
                                                )
                                            )
                                        )
                                        or exists (
                                            select 1
                                            from public.fight_post_channels as channel
                                            join public.fights as posted
                                                on posted.id = channel.fight_id
                                            where channel.post_id = post.id
                                                and (
                                                    membership.fight_id = channel.fight_id
                                                    or (
                                                        posted.series_id is not null
                                                        and exists (
                                                            select 1 from public.fights as sibling
                                                            where sibling.series_id = posted.series_id
                                                                and sibling.id = membership.fight_id
                                                        )
                                                    )
                                                )
                                        )
                                    )
                            )
                        )
                        or (
                            ${fightId ?? null}::uuid is null
                            and post.app_wide
                        )
                        or (
                            ${fightId ?? null}::uuid is null
                            and post.to_friends
                            and (
                                post.author_id = ${userId}
                                or (
                                    exists (
                                        select 1
                                        from private.profile_friendships as friendship
                                        where friendship.user_low = least(${userId}::uuid, post.author_id)
                                            and friendship.user_high = greatest(${userId}::uuid, post.author_id)
                                            and friendship.state = 'accepted'
                                    )
                                    and not exists (
                                        select 1 from (
                                            select blocker_id, blocked_id from private.profile_blocks
                                            union all select blocker_id, blocked_id from private.feed_blocks
                                            union all select blocker_id, blocked_id from private.feedback_blocks
                                        ) as blocked
                                        where (blocked.blocker_id = post.author_id and blocked.blocked_id = ${userId})
                                            or (blocked.blocker_id = ${userId} and blocked.blocked_id = post.author_id)
                                    )
                                )
                            )
                        )
                    )
                order by post.created_at desc, post.id desc
                limit ${query.limit + 1}
            `
        : await database<PostRow[]>`
                select
                    post.id, post.audience::text as audience, post.fight_id, post.broadcast, post.to_friends,
                    coalesce(fight.name, '') as fight_name, post.body,
                    to_char(post.created_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') as created_at,
                    post.author_id, profile.handle as author_handle, profile.display_name as author_display_name,
                    profile.companion_id as author_companion_id,
                    profile.companion_image_url as author_companion_image_url,
                    avatar.id as avatar_id, avatar.kind::text as avatar_kind, avatar.purpose::text as avatar_purpose,
                    avatar.status::text as avatar_status, avatar.object_path as avatar_object_path,
                    avatar.original_filename as avatar_original_filename, avatar.content_type as avatar_content_type,
                    avatar.byte_size::text as avatar_byte_size, avatar.width as avatar_width,
                    avatar.height as avatar_height, avatar.duration_ms as avatar_duration_ms,
                    avatar.sha256 as avatar_sha256, avatar.created_at as avatar_created_at
                from public.fight_posts as post
                left join public.fights as fight on fight.id = post.fight_id
                join public.profiles as profile
                    on profile.id = post.author_id and profile.deleted_at is null
                left join public.media_objects as avatar
                    on avatar.id = profile.avatar_media_id and avatar.status = 'ready'
                where not exists (
                        select 1 from private.feed_blocks as blocked
                        where blocked.blocker_id = ${userId} and blocked.blocked_id = post.author_id
                    )
                    and (
                        (
                            ${fightId ?? null}::uuid is not null
                            and (
                                exists (
                                    select 1
                                    from public.fight_post_channels as channel
                                    join public.fights as posted
                                        on posted.id = channel.fight_id
                                    where channel.post_id = post.id
                                        and (
                                            channel.fight_id = ${fightId ?? null}
                                            or (
                                                posted.series_id is not null
                                                and posted.series_id = (
                                                    select viewed.series_id from public.fights as viewed where viewed.id = ${fightId ?? null}
                                                )
                                            )
                                        )
                                )
                                or (
                                    post.audience = 'fight'
                                    and (
                                        post.fight_id = ${fightId ?? null}
                                        or (
                                            fight.series_id is not null
                                            and fight.series_id = (
                                                select viewed.series_id from public.fights as viewed where viewed.id = ${fightId ?? null}
                                            )
                                        )
                                    )
                                )
                            )
                        )
                        or (
                            ${fightId ?? null}::uuid is null
                            and ${includeMainAudience}::boolean
                            and post.audience = 'main'
                            and not post.to_friends
                            and (
                                post.author_id = ${userId}
                                or exists (
                                    select 1
                                    from public.fight_members as me
                                    join public.fight_members as them
                                        on them.fight_id = me.fight_id
                                    join public.fights as shared
                                        on shared.id = me.fight_id
                                    where me.user_id = ${userId}
                                        and them.user_id = post.author_id
                                        and me.state in ('accepted', 'deferred')
                                        and them.state in ('accepted', 'deferred')
                                        and shared.host_id is null
                                )
                            )
                        )
                        or (
                            ${fightId ?? null}::uuid is null
                            and ${includeSharedFightFeed}::boolean
                            and exists (
                                select 1
                                from public.fight_members as membership
                                join public.fights as joined
                                    on joined.id = membership.fight_id
                                where membership.user_id = ${userId}
                                    and membership.state in ('accepted', 'deferred')
                                    and joined.host_id is distinct from ${userId}::uuid
                                    and (
                                        (
                                            post.audience = 'fight'
                                            and (
                                                membership.fight_id = post.fight_id
                                                or (
                                                    fight.series_id is not null
                                                    and exists (
                                                        select 1 from public.fights as sibling
                                                        where sibling.series_id = fight.series_id
                                                            and sibling.id = membership.fight_id
                                                    )
                                                )
                                            )
                                        )
                                        or exists (
                                            select 1
                                            from public.fight_post_channels as channel
                                            join public.fights as posted
                                                on posted.id = channel.fight_id
                                            where channel.post_id = post.id
                                                and (
                                                    membership.fight_id = channel.fight_id
                                                    or (
                                                        posted.series_id is not null
                                                        and exists (
                                                            select 1 from public.fights as sibling
                                                            where sibling.series_id = posted.series_id
                                                                and sibling.id = membership.fight_id
                                                        )
                                                    )
                                                )
                                        )
                                    )
                            )
                        )
                        or (
                            ${fightId ?? null}::uuid is null
                            and post.app_wide
                        )
                        or (
                            ${fightId ?? null}::uuid is null
                            and post.to_friends
                            and (
                                post.author_id = ${userId}
                                or (
                                    exists (
                                        select 1
                                        from private.profile_friendships as friendship
                                        where friendship.user_low = least(${userId}::uuid, post.author_id)
                                            and friendship.user_high = greatest(${userId}::uuid, post.author_id)
                                            and friendship.state = 'accepted'
                                    )
                                    and not exists (
                                        select 1 from (
                                            select blocker_id, blocked_id from private.profile_blocks
                                            union all select blocker_id, blocked_id from private.feed_blocks
                                            union all select blocker_id, blocked_id from private.feedback_blocks
                                        ) as blocked
                                        where (blocked.blocker_id = post.author_id and blocked.blocked_id = ${userId})
                                            or (blocked.blocker_id = ${userId} and blocked.blocked_id = post.author_id)
                                    )
                                )
                            )
                        )
                    )
                order by post.created_at desc, post.id desc
                limit ${query.limit + 1}
            `;
    const page = rows.slice(0, query.limit);
    const last = page.at(-1);
    return {
        posts: await mapPosts(userId, page, database),
        next_cursor:
            rows.length > query.limit && last
                ? `${cursorStamp(last.created_at)}|${last.id}`
                : null,
    };
}

async function insertFightPost(
    userId: string,
    audience: FeedAudience,
    fightId: string | null,
    body: string,
    mediaIds: string[],
    tagIds: string[],
    channelIds: string[],
    broadcast: boolean,
    appWide: boolean,
    toFriends: boolean,
    database: Sql,
): Promise<string> {
    const [created] = await database<{ id: string }[]>`
        insert into public.fight_posts (
            fight_id, author_id, body, audience, broadcast, app_wide, to_friends
        )
        values (
            ${fightId}, ${userId}, ${body}, ${audience}, ${broadcast}, ${appWide}, ${toFriends}
        )
        returning id
    `;
    if (!created) {
        throw new ApiError(
            500,
            ERROR_CODES.db_error,
            "Could not save that post",
        );
    }
    const channels =
        channelIds.length > 0 ? channelIds : fightId ? [fightId] : [];
    for (const channelId of channels) {
        await database`
            insert into public.fight_post_channels (post_id, fight_id)
            values (${created.id}, ${channelId})
        `;
    }
    for (const [index, mediaId] of mediaIds.entries()) {
        await database`
            insert into public.fight_post_media (post_id, media_id, sort)
            values (${created.id}, ${mediaId}, ${index})
        `;
    }
    for (const tagId of tagIds) {
        await database`
            insert into public.fight_post_tags (post_id, user_id)
            values (${created.id}, ${tagId})
        `;
    }
    return created.id;
}

async function loadPostRows(ids: string[], database: Sql): Promise<PostRow[]> {
    if (ids.length === 0) return [];
    return database<PostRow[]>`
        select
            post.id, post.audience::text as audience, post.fight_id, post.broadcast, post.to_friends,
            coalesce(fight.name, '') as fight_name, post.body, post.created_at,
            post.author_id, profile.handle as author_handle, profile.display_name as author_display_name,
            profile.companion_id as author_companion_id,
                    profile.companion_image_url as author_companion_image_url,
            avatar.id as avatar_id, avatar.kind::text as avatar_kind, avatar.purpose::text as avatar_purpose,
            avatar.status::text as avatar_status, avatar.object_path as avatar_object_path,
            avatar.original_filename as avatar_original_filename, avatar.content_type as avatar_content_type,
            avatar.byte_size::text as avatar_byte_size, avatar.width as avatar_width,
            avatar.height as avatar_height, avatar.duration_ms as avatar_duration_ms,
            avatar.sha256 as avatar_sha256, avatar.created_at as avatar_created_at
        from public.fight_posts as post
        left join public.fights as fight on fight.id = post.fight_id
        join public.profiles as profile
            on profile.id = post.author_id and profile.deleted_at is null
        left join public.media_objects as avatar
            on avatar.id = profile.avatar_media_id and avatar.status = 'ready'
        where post.id in ${database(ids)}
        order by post.created_at desc, post.id desc
    `;
}

async function preparePostMedia(
    userId: string,
    mediaIds: string[],
    database: Sql,
): Promise<string[]> {
    const uniqueMediaIds = [...new Set(mediaIds)];
    const media = await loadReadyMedia(
        userId,
        uniqueMediaIds,
        "fight_post",
        database,
    );
    if (media.length !== uniqueMediaIds.length) {
        throw new ApiError(
            400,
            ERROR_CODES.validation,
            "Every photo or video must be one you just uploaded",
        );
    }
    const videoCount = media.filter((row) => row.kind === "video").length;
    if (videoCount > 1 || (videoCount > 0 && media.length > 1)) {
        throw new ApiError(
            400,
            ERROR_CODES.validation,
            "Post one video by itself",
        );
    }
    if (uniqueMediaIds.length > 0) {
        const [taken] = await database<{ n: number }[]>`
            select count(*)::int as n
            from public.fight_post_media
            where media_id in ${database(uniqueMediaIds)}
        `;
        if ((taken?.n ?? 0) > 0) {
            throw new ApiError(
                409,
                ERROR_CODES.conflict,
                "A photo was already used on another post",
            );
        }
    }
    return uniqueMediaIds;
}

/** Resolves a notification target independently of the feed's loaded pages. */
export async function getFightPost(
    userId: string,
    postId: string,
    database: Sql = createDatabaseClient(),
): Promise<FightPostResponse> {
    return database.begin("isolation level repeatable read read only", async (sql) => {
        await loadVisiblePost(userId, postId, sql);
        const [blocked] = await sql`
            select 1 from private.feed_blocks as blocked
            join public.fight_posts as post on post.id = ${postId}
            where (blocked.blocker_id = ${userId} and blocked.blocked_id = post.author_id)
                or (blocked.blocked_id = ${userId} and blocked.blocker_id = post.author_id)
            limit 1
        `;
        const [row] = await loadPostRows([postId], sql);
        if (blocked || !row) {
            throw new ApiError(404, ERROR_CODES.not_found, "Post not found");
        }
        const [post] = await mapPosts(userId, [row], sql);
        return { post };
    });
}

export async function createFightPost(
    userId: string,
    fightId: string,
    input: CreateFightPostRequest,
    database: Sql = createDatabaseClient(),
): Promise<FightPostResponse> {
    await requireRosterMember(userId, fightId, database);
    const [rate] = await database<{ n: number }[]>`
        select count(*)::int as n
        from public.fight_posts
        where author_id = ${userId}
            and created_at > now() - interval '24 hours'
    `;
    if ((rate?.n ?? 0) >= POST_LIMIT_PER_DAY) {
        throw new ApiError(
            429,
            ERROR_CODES.rate_limited,
            "You’ve posted a few times recently. Try again later.",
        );
    }

    const createdId = await database.begin("read write", async (sql) => {
        const mediaIds = await preparePostMedia(userId, input.media_ids, sql);
        const mentionIds = await eligibleMentionUserIds(
            sql,
            userId,
            [],
            mentionHandlesFromBody(input.body),
            [fightId],
        );
        const id = await insertFightPost(
            userId,
            "fight",
            fightId,
            input.body,
            mediaIds,
            mentionIds,
            [fightId],
            false,
            false,
            false,
            sql,
        );
        await enqueueMentionNotifications(sql, {
            actorId: userId,
            postId: id,
            userIds: mentionIds,
            preferredFightId: fightId,
        });
        await enqueueFightFeedPostNotifications(sql, {
            fightId,
            postId: id,
            actorId: userId,
            skipUserIds: mentionIds,
        });
        return id;
    });

    const [row] = await loadPostRows([createdId], database);
    if (!row) {
        throw new ApiError(
            500,
            ERROR_CODES.db_error,
            "Could not load that post",
        );
    }
    const [created] = await mapPosts(userId, [row], database);
    if (!created) {
        throw new ApiError(
            500,
            ERROR_CODES.db_error,
            "Could not load that post",
        );
    }
    return { post: created };
}

export async function createFeedPosts(
    userId: string,
    input: CreateFeedPostsRequest,
    database: Sql = createDatabaseClient(),
): Promise<FightPostBatchResponse> {
    let includeMain = false;
    let includeBroadcast = false;
    let includeFriends = false;
    const askedFightIds: string[] = [];
    for (const destination of input.destinations) {
        switch (destination.type) {
            case "main":
                includeMain = true;
                break;
            case "broadcast":
                includeBroadcast = true;
                break;
            case "friends":
                includeFriends = true;
                break;
            case "fight":
                if (!askedFightIds.includes(destination.fight_id)) {
                    askedFightIds.push(destination.fight_id);
                }
                break;
            default: {
                const _exhaustive: never = destination;
                throw new ApiError(
                    400,
                    ERROR_CODES.validation,
                    `Unsupported destination ${JSON.stringify(_exhaustive)}`,
                );
            }
        }
    }
    if (includeBroadcast && (includeMain || includeFriends || askedFightIds.length > 0)) {
        throw new ApiError(
            400,
            ERROR_CODES.validation,
            "Broadcast is its own post",
        );
    }
    if (
        !includeBroadcast &&
        !includeMain &&
        !includeFriends &&
        askedFightIds.length === 0
    ) {
        throw new ApiError(
            400,
            ERROR_CODES.validation,
            "Pick at least one place to post",
        );
    }
    if (
        includeBroadcast &&
        !isFitFightAdmin(await readAdminViewer(userId, database))
    ) {
        throw new ApiError(
            403,
            ERROR_CODES.forbidden,
            "Only a FitFight admin can broadcast",
        );
    }
    const fightIds = await joinedFightIds(userId, askedFightIds, database);
    if (
        fightIds.length === 0 &&
        !includeMain &&
        !includeFriends &&
        !includeBroadcast
    ) {
        throw new ApiError(
            403,
            ERROR_CODES.forbidden,
            "Join this fight to see its posts",
        );
    }
    if (includeMain) {
        const [circle] = await database<{ n: number }[]>`
            select count(*)::int as n
            from public.fight_members as member
            join public.fights as fight on fight.id = member.fight_id
            where member.user_id = ${userId}
                and member.state in ('accepted', 'deferred')
                and fight.host_id is null
        `;
        if ((circle?.n ?? 0) === 0) {
            throw new ApiError(
                403,
                ERROR_CODES.forbidden,
                "Join a fight before posting to Main",
            );
        }
    }

    const [rate] = await database<{ n: number }[]>`
        select count(*)::int as n
        from public.fight_posts
        where author_id = ${userId}
            and created_at > now() - interval '24 hours'
    `;
    if ((rate?.n ?? 0) + 1 > POST_LIMIT_PER_DAY) {
        throw new ApiError(
            429,
            ERROR_CODES.rate_limited,
            "You’ve posted a few times recently. Try again later.",
        );
    }

    const broadcast = includeMain || includeBroadcast;
    const wantedTags = includeBroadcast
        ? []
        : [...new Set(input.tagged_user_ids)].filter((id) => id !== userId);
    const createdIds = await database.begin("read write", async (sql) => {
        const mediaIds = await preparePostMedia(userId, input.media_ids, sql);
        const mentionIds = await eligibleMentionUserIds(
            sql,
            userId,
            wantedTags,
            mentionHandlesFromBody(input.body),
            fightIds,
        );
        const tagIds = includeBroadcast ? [] : mentionIds;
        const createdId = includeBroadcast
            ? await insertFightPost(
                  userId,
                  "main",
                  null,
                  input.body,
                  mediaIds,
                  [],
                  [],
                  true,
                  true,
                  false,
                  sql,
              )
            : fightIds.length > 0
              ? await insertFightPost(
                    userId,
                    "fight",
                    fightIds[0] ?? null,
                    input.body,
                    mediaIds,
                    tagIds,
                    fightIds,
                    broadcast,
                    false,
                    includeFriends,
                    sql,
                )
              : await insertFightPost(
                    userId,
                    "main",
                    null,
                    input.body,
                    mediaIds,
                    tagIds,
                    [],
                    broadcast,
                    false,
                    includeFriends,
                    sql,
                );
        await enqueueMentionNotifications(sql, {
            actorId: userId,
            postId: createdId,
            userIds: mentionIds,
            preferredFightId: fightIds[0] ?? null,
        });
        for (const destinationFightId of fightIds) {
            await enqueueFightFeedPostNotifications(sql, {
                fightId: destinationFightId,
                postId: createdId,
                actorId: userId,
                skipUserIds: mentionIds,
            });
        }
        return [createdId];
    });

    return {
        posts: await mapPosts(
            userId,
            await loadPostRows(createdIds, database),
            database,
        ),
    };
}

export async function listFeedPeople(
    userId: string,
    query: ListFeedPeopleQuery,
    database: Sql = createDatabaseClient(),
): Promise<FeedPeopleResponse> {
    const askedFightIds = (query.fight_ids ?? "")
        .split(",")
        .map((value) => value.trim())
        .filter((value) => value.length > 0);
    for (const fightId of askedFightIds) {
        if (
            !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
                fightId,
            )
        ) {
            throw new ApiError(
                400,
                ERROR_CODES.validation,
                "fight_ids must be UUID v4 values",
            );
        }
    }
    const fightIds = await joinedFightIds(userId, askedFightIds, database);
    const includeMain = query.main === "true" || query.main === "1";
    if (!includeMain && fightIds.length === 0) {
        return { people: [] };
    }

    const rows = await database<
        (MediaRow &
            AvatarMediaColumns & {
                user_id: string;
                handle: string;
                display_name: string;
                companion_id: string | null;
                companion_image_url: string | null;
            })[]
    >`
        select distinct
            profile.id as user_id, profile.handle, profile.display_name, profile.companion_id, profile.companion_image_url,
            avatar.id as avatar_id, avatar.kind::text as avatar_kind, avatar.purpose::text as avatar_purpose,
            avatar.status::text as avatar_status, avatar.object_path as avatar_object_path,
            avatar.original_filename as avatar_original_filename, avatar.content_type as avatar_content_type,
            avatar.byte_size::text as avatar_byte_size, avatar.width as avatar_width,
            avatar.height as avatar_height, avatar.duration_ms as avatar_duration_ms,
            avatar.sha256 as avatar_sha256, avatar.created_at as avatar_created_at
        from public.profiles as profile
        left join public.media_objects as avatar
            on avatar.id = profile.avatar_media_id and avatar.status = 'ready'
        where profile.deleted_at is null
            and profile.id <> ${userId}
            and not exists (
                select 1 from private.feed_blocks as blocked
                where (blocked.blocker_id = ${userId} and blocked.blocked_id = profile.id)
                      or (blocked.blocker_id = profile.id and blocked.blocked_id = ${userId})
            )
            and exists (
                select 1
                from public.fight_members as done_me
                join public.fight_members as done_them
                    on done_them.fight_id = done_me.fight_id
                join public.fights as done_fight
                    on done_fight.id = done_me.fight_id
                where done_me.user_id = ${userId}
                    and done_them.user_id = profile.id
                    and done_me.state = 'accepted'
                    and done_them.state = 'accepted'
                    and done_fight.state = 'final'
                    and done_fight.host_id is null
            )
            and (
                (
                    ${includeMain}::boolean
                    and exists (
                        select 1
                        from public.fight_members as me
                        join public.fight_members as them
                            on them.fight_id = me.fight_id
                        where me.user_id = ${userId}
                            and them.user_id = profile.id
                            and me.state in ('accepted', 'deferred')
                            and them.state in ('accepted', 'deferred')
                    )
                )
                or (
                    ${fightIds.length > 0}::boolean
                    and exists (
                        select 1
                        from public.fight_members as membership
                        where membership.user_id = profile.id
                            and membership.state in ('accepted', 'deferred')
                            and membership.fight_id in ${database(fightIds.length > 0 ? fightIds : [userId])}
                    )
                )
            )
        order by profile.handle
        limit 80
    `;

    const urls = await signMediaUrls(
        rows.flatMap((row) =>
            row.avatar_object_path ? [row.avatar_object_path] : [],
        ),
    );
    const people = [];
    for (const row of rows) {
        people.push({
            user_id: row.user_id,
            handle: row.handle,
            display_name: row.display_name,
            avatar: mapAvatar(row, row.user_id, urls),
            companion_id: companionIdSchema.nullable().parse(row.companion_id),
            ...(row.companion_id === "custom" && row.companion_image_url ? { companion_image_url: row.companion_image_url } : {}),
        });
    }
    return { people };
}

export async function updateFightPost(
    userId: string,
    postId: string,
    input: UpdateFightPostRequest,
    database: Sql = createDatabaseClient(),
): Promise<FightPostResponse> {
    const post = await loadVisiblePost(userId, postId, database);
    if (post.author_id !== userId) {
        throw new ApiError(404, ERROR_CODES.not_found, "Post not found");
    }
    const [media] = await database<{ n: number }[]>`
        select count(*)::int as n
        from public.fight_post_media
        where post_id = ${postId}
    `;
    if (input.body.length === 0 && (media?.n ?? 0) === 0) {
        throw new ApiError(
            400,
            ERROR_CODES.validation,
            "Add a photo, a video, or a short note",
        );
    }
    const [updated] = await database<{ id: string }[]>`
        update public.fight_posts
        set body = ${input.body}
        where id = ${postId}
            and author_id = ${userId}
        returning id
    `;
    if (!updated) {
        throw new ApiError(404, ERROR_CODES.not_found, "Post not found");
    }
    const [row] = await loadPostRows([postId], database);
    if (!row) {
        throw new ApiError(
            500,
            ERROR_CODES.db_error,
            "Could not load that post",
        );
    }
    const [mapped] = await mapPosts(userId, [row], database);
    if (!mapped) {
        throw new ApiError(
            500,
            ERROR_CODES.db_error,
            "Could not load that post",
        );
    }
    return { post: mapped };
}

export async function deleteFightPost(
    userId: string,
    fightId: string | undefined,
    postId: string,
    database: Sql = createDatabaseClient(),
): Promise<void> {
    const post = await loadVisiblePost(userId, postId, database);
    if (post.author_id !== userId) {
        throw new ApiError(404, ERROR_CODES.not_found, "Post not found");
    }
    if (fightId && post.fight_id !== fightId) {
        throw new ApiError(404, ERROR_CODES.not_found, "Post not found");
    }
    const [deleted] = await database<{ id: string }[]>`
        delete from public.fight_posts
        where id = ${postId}
            and author_id = ${userId}
        returning id
    `;
    if (!deleted) {
        throw new ApiError(404, ERROR_CODES.not_found, "Post not found");
    }
}

export async function reportFightPost(
    userId: string,
    fightId: string | undefined,
    postId: string,
    input: ReportFightPostRequest,
    database: Sql = createDatabaseClient(),
): Promise<ReportFightPostResponse> {
    const post = await loadVisiblePost(userId, postId, database);
    if (fightId && post.fight_id !== fightId) {
        throw new ApiError(404, ERROR_CODES.not_found, "Post not found");
    }
    if (post.author_id === userId) {
        throw new ApiError(
            400,
            ERROR_CODES.validation,
            "You cannot report your own post",
        );
    }
    await database`
        insert into private.fight_post_reports (post_id, reporter_id, reason)
        values (${postId}, ${userId}, ${input.reason})
        on conflict (post_id, reporter_id) do update set reason = excluded.reason
    `;
    return { reported: true };
}

export async function blockFeedAuthor(
    userId: string,
    blockedId: string,
    database: Sql = createDatabaseClient(),
): Promise<BlockFeedAuthorResponse> {
    if (userId === blockedId) {
        throw new ApiError(
            400,
            ERROR_CODES.validation,
            "You cannot hide yourself",
        );
    }
    const [profile] = await database<{ user_id: string }[]>`
        select id as user_id from public.profiles
        where id = ${blockedId} and deleted_at is null
    `;
    if (!profile) {
        throw new ApiError(
            404,
            ERROR_CODES.not_found,
            "That person is not on FitFight",
        );
    }
    await database.begin("read write", async (sql) => {
        await sql`
            insert into private.feed_blocks (blocker_id, blocked_id)
            values (${userId}, ${blockedId})
            on conflict (blocker_id, blocked_id) do nothing
        `;
        await endFriendFight(sql, userId, blockedId);
    });
    return { blocked: true };
}

export async function listPostReactions(
    userId: string,
    postId: string,
    database: Sql = createDatabaseClient(),
): Promise<FightPostReaction[]> {
    const rows = await database<ReactionRow[]>`
        select
            reaction.post_id,
            reaction.emoji,
            count(*)::int as count,
            bool_or(reaction.user_id = ${userId}) as mine
        from public.fight_post_reactions as reaction
        where reaction.post_id = ${postId}
        group by reaction.post_id, reaction.emoji
        order by count(*) desc, reaction.emoji
    `;
    return rows.map((row) => ({
        emoji: row.emoji,
        count: row.count,
        mine: row.mine,
    }));
}
