import Foundation

@main
struct APIContractTests {
    static func main() throws {
        let fixtures = URL(fileURLWithPath: CommandLine.arguments[1], isDirectory: true)
        let decoder = JSONDecoder()
        decoder.dateDecodingStrategy = .iso8601

        let allowance = try decoder.decode(FitFightAIAllowance.self,
            from: Data(contentsOf: fixtures.appendingPathComponent("ai-allowance.json")))
        precondition(allowance.available == 2 && allowance.reserved == 1 && allowance.avatarPrice == 1)
        let pendingAI = try decoder.decode(FitFightAIRequest.self,
            from: Data(contentsOf: fixtures.appendingPathComponent("ai-run-pending.json")))
        precondition(pendingAI.status == .pending && pendingAI.pollAfterSeconds == 3)
        precondition(pendingAI.failure == nil && pendingAI.imageURL == nil)
        let completedAI = try decoder.decode(FitFightAIRequest.self,
            from: Data(contentsOf: fixtures.appendingPathComponent("ai-run-completed.json")))
        precondition(completedAI.status == .completed && completedAI.imageURL?.scheme == "https")
        precondition(completedAI.pollAfterSeconds == nil && completedAI.failure == nil)
        let fitnessAI = try decoder.decode(FitFightAIRequest.self,
            from: Data(contentsOf: fixtures.appendingPathComponent("ai-run-fitness.json")))
        precondition(fitnessAI.workflow == .fitness && fitnessAI.status == .completed)
        precondition(fitnessAI.imageURL == nil && fitnessAI.fitnessImages?.strong.lastPathComponent == "strong.png")
        let groupAI = try decoder.decode(FitFightAIRequest.self,
            from: Data(contentsOf: fixtures.appendingPathComponent("ai-run-group-photo.json")))
        precondition(groupAI.workflow == .groupPhoto && groupAI.imageURL?.lastPathComponent == "photo.png")
        precondition(groupAI.fitnessImages == nil)
        precondition(allowance.fitnessPrice == nil && allowance.groupPhotoPrice == nil)
        let aiLibrary = try decoder.decode([FitFightAILibraryEntry].self,
            from: Data(contentsOf: fixtures.appendingPathComponent("ai-library.json")))
        precondition(aiLibrary.map(\.workflow) == [.avatar, .fitness, .groupPhoto])
        precondition(aiLibrary[1].images.map(\.stage) == ["resting", "soft", "average", "fit", "strong"])
        precondition(aiLibrary[0].images[0].url.absoluteString == "https://supabase.tryblend.ai/avatar-image_url.png")
        let unconfirmedAI = try decoder.decode(FitFightAIRequest.self,
            from: Data(contentsOf: fixtures.appendingPathComponent("ai-run-unconfirmed.json")))
        precondition(unconfirmedAI.failure?.code == "ai_start_unconfirmed")
        precondition(unconfirmedAI.failure?.requestID == unconfirmedAI.requestID)
        let busyAI = try decoder.decode(FitFightAIError.self,
            from: Data(contentsOf: fixtures.appendingPathComponent("ai-error.json")))
        precondition(busyAI.retryAfterSeconds == 30 && busyAI.requestID == pendingAI.requestID)
        // Older errors remain decodable without the additive recovery fields.
        let olderAI = try decoder.decode(FitFightAIError.self,
            from: Data("{\"code\":\"ai_failed\",\"error\":\"Try again later.\"}".utf8))
        precondition(olderAI.retryAfterSeconds == nil && olderAI.requestID == nil)
        let legacyCommentData = try Data(contentsOf: fixtures.appendingPathComponent("post-comment-list-legacy-response.json"))
        let currentCommentData = try Data(contentsOf: fixtures.appendingPathComponent("post-comment-list-like-response.json"))
        let legacyComments = try decoder.decode(FitFightFightPostCommentList.self, from: legacyCommentData)
        let currentComments = try decoder.decode(FitFightFightPostCommentList.self, from: currentCommentData)
        precondition(legacyComments.comments[0].likeCount == nil && legacyComments.comments[0].likedByMe == nil,
                     "Responses for installed clients remain decodable without comment like fields")
        precondition(currentComments.comments[0].likeCount == 2 && currentComments.comments[0].likedByMe == true)
        let encodedComment = try JSONSerialization.jsonObject(with: JSONEncoder().encode(currentComments.comments[0])) as! [String: Any]
        precondition(encodedComment["like_count"] as? Int == 2 && encodedComment["liked_by_me"] as? Bool == true,
                     "Cached comment like fields retain their API snake-case keys")
        let releasedComments = try decoder.decode(Build201FightPostCommentList.self, from: currentCommentData)
        precondition(releasedComments.comments[0].body == "See you on the walk!",
                     "The byte-identical build 201, 202, and 204 comment decoder ignores additive like fields")
        let likeData = try Data(contentsOf: fixtures.appendingPathComponent("post-comment-like-response.json"))
        let like = try decoder.decode(FitFightFightPostCommentLike.self, from: likeData)
        precondition(like.likeCount == 3 && like.likedByMe)

        let reactionPeopleData = try Data(contentsOf: fixtures.appendingPathComponent("post-reaction-people-response.json"))
        let reactionPeople = try decoder.decode(FitFightFightPostReactionPeople.self, from: reactionPeopleData)
        precondition(reactionPeople.people.count == 2)
        precondition(reactionPeople.people[0].handle == "marc" && reactionPeople.people[0].emoji == "❤️")
        precondition(reactionPeople.people[0].displayName == "Marc Lamy")
        precondition(reactionPeople.nextCursor == reactionPeople.people[1].id.uuidString.lowercased())
        let emptyReactions = try decoder.decode(FitFightFightPostReactionPeople.self, from: Data("{\"people\":[],\"next_cursor\":null}".utf8))
        precondition(emptyReactions.people.isEmpty && emptyReactions.nextCursor == nil)

        let friendsPostJSON = """
        {"id":"bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb","audience":"main","fight_id":null,"fight_name":"","broadcast":false,\
        "to_friends":true,"channels":[],"body":"Lunch walk","created_at":"2026-10-15T12:00:00.000000Z",\
        "author":{"user_id":"11111111-1111-4111-8111-111111111111","handle":"marc","display_name":"Marc","avatar":null,"companion_id":null},\
        "media":[],"tags":[],"reactions":[],"comment_count":0,"mine":false}
        """
        let friendsPost = try decoder.decode(FitFightFightPost.self, from: Data(friendsPostJSON.utf8))
        precondition(friendsPost.toFriends && friendsPost.channelLabel == "Friends", "Friends-only posts say Friends, not Public")
        let olderPost = try decoder.decode(FitFightFightPost.self,
            from: Data(friendsPostJSON.replacingOccurrences(of: "\"to_friends\":true,", with: "").utf8))
        precondition(!olderPost.toFriends && olderPost.channelLabel == "Public", "Posts from an older backend still decode")

        let profileData = try Data(contentsOf: fixtures.appendingPathComponent("profile.json"))
        let profile = try decoder.decode(FitFightProfile.self, from: profileData)
        precondition(profile.userId.uuidString.lowercased() == "11111111-1111-4111-8111-111111111111")
        precondition(profile.atHandle == "@marc" && profile.initials == "ML")
        precondition(profile.handleSetAt == "2026-09-01T10:00:00Z")
        precondition(profile.referralCode?.uuidString.lowercased() == "22222222-2222-4222-8222-222222222222")
        precondition(profile.companionId == nil)
        precondition(profile.companionPrompt == nil)
        precondition(profile.timeZone == nil, "Older profiles remain decodable")
        var generatedProfile = profile
        generatedProfile.companionId = "custom"
        generatedProfile.companionImageURL = aiLibrary[0].images[0].url
        precondition(generatedProfile.photoURL == aiLibrary[0].images[0].url)
        let restoredGeneratedProfile = try decoder.decode(FitFightProfile.self, from: JSONEncoder().encode(generatedProfile))
        precondition(restoredGeneratedProfile == generatedProfile)
        let oldProfile = try decoder.decode(Build201Profile.self, from: profileData)
        let oldReaderWithGeneratedImage = try decoder.decode(Build201Profile.self, from: JSONEncoder().encode(generatedProfile))
        precondition(oldReaderWithGeneratedImage.userId == oldProfile.userId)
        precondition(oldReaderWithGeneratedImage.handle == oldProfile.handle)
        precondition(oldReaderWithGeneratedImage.avatar == oldProfile.avatar)
        precondition(oldReaderWithGeneratedImage.companionId == "custom")

        var zonedProfileJSON = try JSONSerialization.jsonObject(with: profileData) as! [String: Any]
        zonedProfileJSON["time_zone"] = "Pacific/Kiritimati"
        let zonedProfile = try decoder.decode(FitFightProfile.self,
            from: JSONSerialization.data(withJSONObject: zonedProfileJSON))
        precondition(zonedProfile.calendarTimeZone.identifier == "Pacific/Kiritimati")
        let cachedZonedProfile = try decoder.decode(FitFightProfile.self, from: JSONEncoder().encode(zonedProfile))
        precondition(cachedZonedProfile == zonedProfile)

        var withCompanionJSON = try JSONSerialization.jsonObject(with: profileData) as! [String: Any]
        withCompanionJSON["companion_id"] = "fox"
        let withCompanion = try decoder.decode(FitFightProfile.self,
            from: JSONSerialization.data(withJSONObject: withCompanionJSON))
        precondition(withCompanion.companionId == "fox")
        precondition(withCompanion.companionPrompt == nil)
        withCompanionJSON["companion_id"] = "limited-pangolin"
        let limitedData = try JSONSerialization.data(withJSONObject: withCompanionJSON)
        let limitedCompanion = try decoder.decode(FitFightProfile.self, from: limitedData)
        let releasedProfile = try decoder.decode(Build201Profile.self, from: limitedData)
        precondition(limitedCompanion.companionId == "limited-pangolin")
        precondition(releasedProfile.companionId == "limited-pangolin" && releasedProfile.companionPrompt == nil)
        // The second Specials roster reaches builds that only know the first one; the id stays an opaque string.
        withCompanionJSON["companion_id"] = "limited-black-panther"
        let rosterData = try JSONSerialization.data(withJSONObject: withCompanionJSON)
        let rosterCompanion = try decoder.decode(FitFightProfile.self, from: rosterData)
        let rosterReleased = try decoder.decode(Build201Profile.self, from: rosterData)
        precondition(rosterCompanion.companionId == "limited-black-panther" && rosterReleased.companionId == "limited-black-panther")
        withCompanionJSON["companion_id"] = "custom"
        withCompanionJSON["companion_prompt"] = "a cream frenchie with gold sunglasses"
        let customCompanion = try decoder.decode(FitFightProfile.self,
            from: JSONSerialization.data(withJSONObject: withCompanionJSON))
        precondition(customCompanion.companionId == "custom")
        precondition(customCompanion.companionPrompt == "a cream frenchie with gold sunglasses")
        precondition(profile.companionName == nil && customCompanion.companionLine == nil,
                     "Profiles from servers without companion names remain decodable")
        withCompanionJSON["companion_name"] = "Sir Waddles"
        withCompanionJSON["companion_line"] = "Slow start. Strong finish."
        let namedData = try JSONSerialization.data(withJSONObject: withCompanionJSON)
        let namedCompanion = try decoder.decode(FitFightProfile.self, from: namedData)
        precondition(namedCompanion.companionName == "Sir Waddles" && namedCompanion.companionLine == "Slow start. Strong finish.")
        let cachedNamedCompanion = try decoder.decode(FitFightProfile.self, from: JSONEncoder().encode(namedCompanion))
        precondition(cachedNamedCompanion == namedCompanion, "The cached profile keeps the companion name and line")
        let releasedNamedCompanion = try decoder.decode(Build201Profile.self, from: namedData)
        precondition(releasedNamedCompanion.companionId == "custom", "Released builds ignore the additive companion name and line")

        guard var extendedProfile = try JSONSerialization.jsonObject(with: profileData) as? [String: Any] else {
            preconditionFailure("Profile fixture must be a JSON object")
        }
        extendedProfile["future_field"] = ["enabled": true]
        let extended = try decoder.decode(FitFightProfile.self,
            from: JSONSerialization.data(withJSONObject: extendedProfile))
        precondition(extended == profile)
        extendedProfile["handle"] = "user_123456789012"
        extendedProfile["handle_set_at"] = NSNull()
        let onboarding = try decoder.decode(FitFightProfile.self,
            from: JSONSerialization.data(withJSONObject: extendedProfile))
        precondition(onboarding.looksGenerated && onboarding.handleSetAt == nil)
        extendedProfile.removeValue(forKey: "handle_set_at")
        extendedProfile.removeValue(forKey: "referral_code")
        let cached = try decoder.decode(FitFightProfile.self,
            from: JSONSerialization.data(withJSONObject: extendedProfile))
        precondition(cached.handleSetAt == nil && cached.referralCode == nil)

        let snapshotData = try Data(contentsOf: fixtures.appendingPathComponent("fight-snapshot.json"))
        guard var extendedSnapshot = try JSONSerialization.jsonObject(with: snapshotData) as? [String: Any] else {
            preconditionFailure("Snapshot fixture must be a JSON object")
        }
        extendedSnapshot["future_field"] = true
        let snapshot = try decoder.decode(FitFightSnapshot.self,
            from: JSONSerialization.data(withJSONObject: extendedSnapshot))
        precondition(snapshot.fights.count == 1 && snapshot.members.count == 2)
        precondition(snapshot.fights[0].timeZone == nil, "Older Fight snapshots remain decodable")
        var zonedFights = extendedSnapshot["fights"] as! [[String: Any]]
        zonedFights[0]["time_zone"] = "Europe/Paris"
        extendedSnapshot["fights"] = zonedFights
        let zonedSnapshot = try decoder.decode(FitFightSnapshot.self,
            from: JSONSerialization.data(withJSONObject: extendedSnapshot))
        precondition(zonedSnapshot.fights[0].timeZone == "Europe/Paris")
        precondition(snapshot.hosted?.name == "Fight Marc" && snapshot.hosted?.rounds == 20
                     && snapshot.hosted?.leading == 12)
        extendedSnapshot.removeValue(forKey: "hosted")
        let unhostedSnapshot = try decoder.decode(FitFightSnapshot.self,
            from: JSONSerialization.data(withJSONObject: extendedSnapshot))
        precondition(unhostedSnapshot.hosted == nil, "Servers before the hosted summary remain decodable")
        precondition(snapshot.fights[0].name == "September Steps" && snapshot.fights[0].actionText == nil)
        precondition(snapshot.members[0].currentValue == 8500 && snapshot.members[0].rank == 1)
        precondition(snapshot.members[0].lastSyncedAt != nil && snapshot.members[0].finalValue == nil)
        precondition(snapshot.members[1].state == "deferred" && snapshot.members[1].rank == nil)
        precondition(snapshot.profiles[0].handle == "marc" && snapshot.profiles[0].handleSetAt == nil)
        precondition(snapshot.profiles[0].avatar?.url?.absoluteString == "https://example.com/marc.jpg")
        precondition(snapshot.profiles[0].companionId == "fox")
        precondition(snapshot.profiles[1].avatar == nil && snapshot.profiles[1].companionId == nil)
        precondition(snapshot.series[0].joinCode == "ABCD" && snapshot.series[0].recurring)
        precondition(snapshot.members[0].stepCheckpoints == nil, "Older snapshot responses remain decodable")
        let checkpointData = try Data(contentsOf: fixtures.appendingPathComponent("fight-snapshot-checkpoints.json"))
        let checkpoints = try decoder.decode(FitFightSnapshot.self, from: checkpointData)
        precondition(checkpoints.members[0].stepCheckpoints?.last?.steps == 8500)
        precondition(checkpoints.members[1].stepCheckpoints == nil)
        precondition(checkpoints.hosted == nil, "Someone who hosts nothing gets a null hosted summary")
        precondition(snapshot.friends == nil && snapshot.fights[0].friends == nil,
                     "Servers before friend fights remain decodable")
        let friendsData = try Data(contentsOf: fixtures.appendingPathComponent("fight-snapshot-friends.json"))
        let friendRounds = try decoder.decode(FitFightSnapshot.self, from: friendsData)
        precondition(friendRounds.friends?.rounds == 1 && friendRounds.friends?.leading == 1
                     && friendRounds.friends?.requests == 2)
        precondition(friendRounds.fights.count == 1 && friendRounds.fights[0].friends == true
                     && friendRounds.fights[0].name == "Friends")
        precondition(friendRounds.fights[0].groupImageUrl?.hasPrefix("https://supabase.tryblend.ai/") == true)
        precondition(snapshot.fights[0].groupImageUrl == nil, "Servers before group images remain decodable")
        guard var unflagged = try JSONSerialization.jsonObject(with: friendsData) as? [String: Any] else {
            preconditionFailure("Friends snapshot fixture must be a JSON object")
        }
        unflagged.removeValue(forKey: "friends")
        var unflaggedFights = unflagged["fights"] as! [[String: Any]]
        unflaggedFights[0].removeValue(forKey: "friends")
        unflagged["fights"] = unflaggedFights
        let withoutFriends = try decoder.decode(FitFightSnapshot.self,
            from: JSONSerialization.data(withJSONObject: unflagged))
        precondition(withoutFriends.friends == nil && withoutFriends.fights[0].friends == nil,
                     "A snapshot without the friends summary or flag hides the Friends card")
        precondition(friendRounds.series[0].friendRoundLength == nil, "Servers before round lengths remain decodable")
        let history = try decoder.decode(FitFightSnapshot.self,
            from: Data(contentsOf: fixtures.appendingPathComponent("fight-snapshot-friends-history.json")))
        precondition(history.series[0].friendRoundLength == "week")
        precondition(history.fights.map(\.state) == ["final", "final", "live"]
                     && Set(history.fights.map(\.seriesId)).count == 1,
                     "Every ended round of a friend pair comes with the live one, for History")

        // Fights that count Strava or Apple Health distance come only with X-FitFight-Client-Features (21 Oct 2026).
        precondition(snapshot.fights[0].metric == nil && snapshot.members[0].valueState == nil
                     && snapshot.members[0].metricCheckpoints == nil, "Snapshots without the feature header stay Steps only")
        let strava = try decoder.decode(FitFightSnapshot.self,
            from: Data(contentsOf: fixtures.appendingPathComponent("fight-snapshot-strava.json")))
        let ride = strava.fights[0].metric
        precondition(ride?.key == "distance" && ride?.source == "strava" && ride?.aggregation == "total"
                     && ride?.unit == "meters" && ride?.sportGroup == "rides" && ride?.sportTypes?.count == 6)
        precondition(ride?.effortDistance == nil && ride?.lowerWins == false && ride?.sharing == "on" && ride?.garminData == true)
        precondition(strava.members.map(\.valueState) == ["shown", "shown", "shown", "not_sharing"])
        precondition(strava.members[1].currentValue == 212_400 && strava.members[1].rank == 1)
        precondition(strava.members[0].metricCheckpoints?.last?.value == 180_100 && strava.members[0].stepCheckpoints == nil,
                     "Strava history comes in metric_checkpoints, never as steps")
        precondition(strava.members[3].currentValue == nil && strava.members[3].rank == nil
                     && strava.members[3].metricCheckpoints == nil, "Not sharing shows no number and no place")
        precondition(strava.series[0].joinCode == nil, "A Strava Fight offers no code and no link")
        let sharingOff = try decoder.decode(FitFightSnapshot.self,
            from: Data(contentsOf: fixtures.appendingPathComponent("fight-snapshot-strava-hidden.json")))
        precondition(sharingOff.fights[0].metric?.sharing == "own_only" && sharingOff.fights[0].metric?.garminData == false)
        precondition(sharingOff.members[0].currentValue == 180_100 && sharingOff.members[0].rank == nil,
                     "With sharing off you keep your own number without a place")
        precondition(sharingOff.members.dropFirst().allSatisfy { $0.valueState == "hidden" && $0.currentValue == nil && $0.rank == nil })
        let invitee = try decoder.decode(FitFightSnapshot.self,
            from: Data(contentsOf: fixtures.appendingPathComponent("fight-snapshot-strava-invitee.json")))
        precondition(invitee.members[2].state == "invited" && invitee.members[2].valueState == "shown"
                     && invitee.members[2].currentValue == nil, "An invitee sees names only")
        precondition(invitee.members.filter { $0.state == "accepted" }.allSatisfy { $0.valueState == "hidden" && $0.currentValue == nil })
        let fastest = try decoder.decode(FitFightSnapshot.self,
            from: Data(contentsOf: fixtures.appendingPathComponent("fight-snapshot-strava-fastest.json")))
        let fiveK = fastest.fights[0].metric
        precondition(fiveK?.key == "best_effort" && fiveK?.aggregation == "fastest" && fiveK?.lowerWins == true
                     && fiveK?.effortDistance == "5k" && fiveK?.unit == "seconds")
        precondition(fastest.members.map(\.finalValue) == [1_499, 1_388, nil] && fastest.members.map(\.rank) == [2, 1, nil],
                     "The lowest time wins, and no run means no time and no place")
        guard var laterState = try JSONSerialization.jsonObject(
            with: Data(contentsOf: fixtures.appendingPathComponent("fight-snapshot-strava.json"))) as? [String: Any] else {
            preconditionFailure("Strava snapshot fixture must be a JSON object")
        }
        var laterMembers = laterState["members"] as! [[String: Any]]
        laterMembers[3]["value_state"] = "paused"
        laterState["members"] = laterMembers
        let later = try decoder.decode(FitFightSnapshot.self, from: JSONSerialization.data(withJSONObject: laterState))
        precondition(later.members[3].valueState == "paused", "A value state added later still decodes")

        let connection = try decoder.decode(FitFightStravaConnection.self,
            from: Data(contentsOf: fixtures.appendingPathComponent("strava-connection.json")))
        precondition(connection.available && connection.tester && connection.connected && connection.activitiesAllowed)
        precondition(connection.athlete?.id == 12_345_678 && connection.athlete?.name == "Alex M."
                     && connection.athlete?.profileURL?.host == "www.strava.com")
        precondition(connection.scopes.contains("activity:read_all") && !connection.spotsFull && connection.lastSyncedAt != nil)
        precondition(connection.history.state == "importing" && connection.history.pagesRead == 2 && connection.sharing == "on")
        precondition(!connection.hiddenStatMetrics && connection.disconnectedAt == nil && connection.disconnectReason == nil)
        let activities = try decoder.decode(FitFightStravaActivities.self,
            from: Data(contentsOf: fixtures.appendingPathComponent("strava-activities.json")))
        precondition(activities.unit == "meters" && activities.total == 180_100 && activities.activities.count == 6)
        precondition(activities.activities.filter { $0.counted == true }.reduce(0) { $0 + $1.distanceM } == 180_100,
                     "The counted rides add up to the Fight total")
        precondition(activities.activities.map(\.reason) == [nil, nil, nil, nil, "manual", "sport"])
        precondition(activities.activities[0].garmin && activities.activities[0].deviceName == "Garmin Edge 1030"
                     && activities.activities[4].deviceName == nil && activities.activities[1].calories == nil)
        precondition(activities.activities[0].stravaURL.absoluteString == "https://www.strava.com/activities/90000000001")

        // Same date handling as FitFightAPI.decoder: generated_at carries milliseconds.
        let serverDecoder = JSONDecoder()
        serverDecoder.dateDecodingStrategy = .custom { decoder in
            let container = try decoder.singleValueContainer()
            let raw = try container.decode(String.self)
            guard let date = parseServerDate(raw) else {
                throw DecodingError.dataCorruptedError(in: container, debugDescription: "Invalid ISO-8601 date \(raw)")
            }
            return date
        }
        let dashboard = try serverDecoder.decode(FitFightAdminDashboard.self,
            from: Data(contentsOf: fixtures.appendingPathComponent("admin-dashboard.json")))
        precondition(dashboard.section == "users" && dashboard.days == 7 && dashboard.environment == "production")
        precondition(dashboard.generatedAt == parseServerDate("2026-09-29T12:00:00.000Z"))
        precondition(dashboard.sections?.map(\.id) == ["overview", "retention", "users"]
                     && dashboard.sections?[1].title == "Retention")
        precondition(dashboard.cards[0].higherIsBetter == true && dashboard.cards[0].previous == 110)
        precondition(dashboard.cards[1].previous == nil && dashboard.cards[1].higherIsBetter == nil,
                     "Cards without a comparison or a direction remain decodable")
        precondition(dashboard.cards[0].example == "FitFight has 123 users now, against 110 a week ago.")
        precondition(dashboard.cards[1].definition == nil && dashboard.cards[1].example == nil,
                     "Cards from servers before 11 Oct 2026 have no texts")
        precondition(dashboard.charts[0].kind == "line" && dashboard.charts[0].xKind == "date")
        precondition(dashboard.bucket == "day" && dashboard.charts[0].example == "6 people signed up on Mon 28 Sep.")
        precondition(dashboard.charts[1].definition == nil && dashboard.charts[1].example == nil,
                     "Charts from servers before 10 Oct 2026 have no texts")
        precondition(!dashboard.charts[0].series[0].previous && dashboard.charts[0].series[1].previous)
        precondition(dashboard.charts[1].xKind == "label" && dashboard.charts[1].cells.isEmpty)
        precondition(dashboard.charts[2].kind == "heatmap" && dashboard.charts[2].cells.count == 6)
        let stravaCard = try serverDecoder.decode(FitFightAdminDashboard.Card.self, from: Data(#"""
            {"id": "strava_connections", "title": "Strava connections", "value": 3, "previous": null, "unit": "count",
             "higher_is_better": null, "note": "Out of 10 test spots", "definition": null, "example": null}
            """#.utf8))
        precondition(stravaCard.value == 3 && stravaCard.unit == "count" && stravaCard.note == "Out of 10 test spots",
                     "The Strava connections card is a server-defined card the iPhone dashboard already draws")
        let usersTable = dashboard.tables?.first
        precondition(usersTable?.id == "newest_users" && usersTable?.pageSize == 20 && usersTable?.total == 123
                     && usersTable?.columns.count == 3 && usersTable?.columns[2].definition == nil,
                     "Server-defined tables decode, so a new one needs no app update")
        precondition(usersTable?.rows.count == 2 && usersTable?.rows[0].cells[0].bold == true
                     && usersTable?.rows[1].cells[2].muted == true && usersTable?.rows[1].cells[0].text == "No username")
        let founder = try serverDecoder.decode(FitFightFounderFights.self,
            from: Data(contentsOf: fixtures.appendingPathComponent("admin-founder-fights.json")))
        precondition(founder.challengers.map(\.handle) == ["lea", "tom"] && founder.challengers[0].displayName == "Lea")
        precondition(founder.challengers[0].day == 5 && founder.challengers[0].days == 30)
        precondition(founder.challengers[0].steps == 41250 && founder.challengers[0].founderSteps == 52010)
        precondition(founder.challengers[1].state == "awaiting_final_sync")
        precondition(founder.challengers[1].wins == 0 && founder.challengers[1].losses == 2 && founder.challengers[1].draws == 1)
        let alerts = try decoder.decode(InAppAlertList.self,
            from: Data(contentsOf: fixtures.appendingPathComponent("in-app-alerts.json"))).alerts
        precondition(alerts.map(\.id) == ["make-your-character", "update-example"])
        precondition(alerts[0].imageURL?.lastPathComponent == "companion-alpaca-1.webp" && alerts[1].imageURL == nil)
        precondition(alerts[0].buttons.map(\.primary) == [true, false] && alerts[0].buttons[0].url == nil)
        precondition(alerts[1].buttons[0].action == "update" && alerts[1].buttons[0].url?.host == "apps.apple.com")
        let laterAction = try decoder.decode(InAppAlertList.self, from: Data(#"""
            {"alerts":[{"id":"x","title":"T","body":"B","image_url":null,"extra":1,
            "buttons":[{"title":"Go","action":"open_store","url":null,"primary":true}]}]}
            """#.utf8))
        precondition(laterAction.alerts[0].buttons[0].action == "open_store", "A newer server's action still decodes")
        print("API contracts: comment likes, profile, onboarding, cached profiles, extra fields, Fight snapshot, Strava Fights, Strava connection and activities, admin dashboard, founder fights, in-app alerts passed")
    }
}

private struct Build201FightPostCommentList: Decodable {
    let comments: [Build201FightPostComment]
    let nextCursor: String?

    enum CodingKeys: String, CodingKey {
        case comments
        case nextCursor = "next_cursor"
    }
}

private struct Build201FightPostComment: Decodable {
    let id: UUID
    let postId: UUID
    let parentId: UUID?
    let body: String
    let createdAt: String
    let author: FitFightFightPost.Author
    let mine: Bool

    enum CodingKeys: String, CodingKey {
        case id, body, author, mine
        case postId = "post_id"
        case parentId = "parent_id"
        case createdAt = "created_at"
    }
}

// Frozen production profile decoder, also used by public build 201.

private struct Build201Profile: Codable, Equatable {
    let userId: UUID
    let handle: String
    let displayName: String
    let handleSetAt: String?
    var referralCode: UUID?
    var avatar: FitFightMedia?
    var companionId: String? = nil
    var companionPrompt: String? = nil

    var atHandle: String { "@\(handle)" }

    var looksGenerated: Bool {
        handle.hasPrefix("user_") && handle.count == 17
    }

    var initials: String {
        let parts = displayName.split(separator: " ").filter { !$0.isEmpty }
        if parts.count >= 2 {
            return String(parts[0].prefix(1) + parts[1].prefix(1)).uppercased()
        }
        if let first = parts.first, !first.isEmpty {
            return String(first.prefix(2)).uppercased()
        }
        return String(handle.prefix(2)).uppercased()
    }

    enum CodingKeys: String, CodingKey {
        case userId = "user_id"
        case handle
        case displayName = "display_name"
        case handleSetAt = "handle_set_at"
        case referralCode = "referral_code"
        case avatar
        case companionId = "companion_id"
        case companionPrompt = "companion_prompt"
    }
}
