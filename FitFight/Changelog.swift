import Foundation

struct ReleaseNote: Identifiable {
    let version: String
    let year: Int
    let month: Int
    let day: Int
    let notes: LocalizedStringResource

    /// Several notes may share one marketing version (TestFlight does not bump it).
    var id: String { "\(version)-\(year)-\(month)-\(day)-\(notes.key)" }

    var date: Date {
        var components = DateComponents()
        components.calendar = Calendar(identifier: .gregorian)
        components.timeZone = TimeZone(secondsFromGMT: 0)
        components.year = year
        components.month = month
        components.day = day
        return components.date ?? .distantPast
    }
}

enum Changelog {
    /// Newest first. Add a row here whenever we ship a user-facing change.
    static let releases: [ReleaseNote] = [
        ReleaseNote(
            version: "1.6.0",
            year: 2026,
            month: 12,
            day: 18,
            notes: "New fights count the higher step total when WHOOP and another device overlap in Apple Health. Update and sync to score. Ongoing fights and past results stay the same."
        ),
        ReleaseNote(
            version: "1.6.0",
            year: 2026,
            month: 12,
            day: 14,
            notes: "When several old fights close at once, you can still see the results in History without a burst of late alerts."
        ),
        ReleaseNote(
            version: "1.5.0",
            year: 2026,
            month: 12,
            day: 14,
            notes: "Your 10K streak now checks the date of your steps after midnight. We also fixed a mix-up when a purchase arrives late."
        ),
        ReleaseNote(
            version: "1.5.0",
            year: 2026,
            month: 12,
            day: 14,
            notes: "You can block someone from their profile, even if they only sent a friend request or left a comment."
        ),
        ReleaseNote(
            version: "1.5.0",
            year: 2026,
            month: 12,
            day: 14,
            notes: "Public fights now close within 24 hours of the end. We fixed late step updates, streaks at launch and second place in History."
        ),
        ReleaseNote(
            version: "1.5.0",
            year: 2026,
            month: 12,
            day: 14,
            notes: "You can buy again after a failed payment. If we cannot finish drawing your character, you can contact support from the character screen."
        ),
        ReleaseNote(
            version: "1.4.0",
            year: 2026,
            month: 12,
            day: 13,
            notes: "Tap the picture at the top of a fight to see who is on it, when the next one comes and why it takes a while."
        ),
        ReleaseNote(
            version: "1.4.0",
            year: 2026,
            month: 12,
            day: 13,
            notes: "New companion: when you are about to pay, Refer a friend sends your link, and you each get one for free."
        ),
        ReleaseNote(
            version: "1.4.0",
            year: 2026,
            month: 12,
            day: 13,
            notes: "Tap the medal on Profile to open your Wall of Honor. See your wins and podium finishes, filter by medal, and revisit each fight."
        ),
        ReleaseNote(
            version: "1.3.0",
            year: 2026,
            month: 10,
            day: 30,
            notes: "Profile now shows your companion in the same pose as Fights, from today's steps. New post: Choose starts with nothing ticked, and fights that are over leave the list. New companion: Create another works at every step, and “Pick the words we draw” is now “Pick from our suggestions”."
        ),
        ReleaseNote(
            version: "1.3.0",
            year: 2026,
            month: 10,
            day: 21,
            notes: "Inside a fight, Bars now shows the newest day first, so today is at the top."
        ),
        ReleaseNote(
            version: "1.3.0",
            year: 2026,
            month: 10,
            day: 20,
            notes: "Dashboard opens on Fights: your win rate in a ring, your place in your last fights (tap one for its summary), your run, and Friends head to head with each friend's score and who leads, sorted A to Z, by most fights or by how long you have been friends. Slide across any chart to read its number; averages sit in a small badge. Steps marks the days you were in a fight. Tap Weeks and months, or a sport, for bars by day, week and month."
        ),
        ReleaseNote(
            version: "1.2.0",
            year: 2026,
            month: 10,
            day: 18,
            notes: "Connect your WHOOP account in Settings → Connectors → WHOOP. FitFight keeps your WHOOP sleep, recovery, strain and workouts, updated every hour."
        ),
        ReleaseNote(
            version: "1.2.1",
            year: 2026,
            month: 10,
            day: 18,
            notes: "Settings now has Connectors: Apple Health, Garmin and WHOOP. Tap Apple Health to sync, review what FitFight can read, and choose which device’s steps count. Garmin and WHOOP show how to send your steps to Apple Health, where FitFight reads them. The sync details are no longer in Settings."
        ),
        ReleaseNote(
            version: "1.2.1",
            year: 2026,
            month: 10,
            day: 17,
            notes: "New post: Photo or video shows Take Photo and Photo Library right under the button, so adding a photo no longer sometimes does nothing."
        ),
        ReleaseNote(
            version: "1.2.1",
            year: 2026,
            month: 10,
            day: 17,
            notes: "The evening summary now says who posted and in which fight."
        ),
        ReleaseNote(
            version: "1.2.1",
            year: 2026,
            month: 10,
            day: 17,
            notes: "The Feed tab shows how many new posts people sent since you last opened it."
        ),
        ReleaseNote(
            version: "1.2.1",
            year: 2026,
            month: 10,
            day: 17,
            notes: "Adding people to a fight: matching usernames show as you type. Tap one to add it, or see right away when no one has that username."
        ),
        ReleaseNote(
            version: "1.2.1",
            year: 2026,
            month: 10,
            day: 17,
            notes: "A fight now needs a title. The loser action is still optional, now fits 240 characters, and its box grows as you type so you can read all of it. The title box grows too."
        ),
        ReleaseNote(
            version: "1.2.1",
            year: 2026,
            month: 10,
            day: 17,
            notes: "Fight pictures now open instantly instead of loading for several seconds."
        ),
        ReleaseNote(
            version: "1.2.1",
            year: 2026,
            month: 10,
            day: 17,
            notes: "Friends: an Add friends button at the top, past rounds in each fight’s History, and a friend fight can now last 1 week instead of a month."
        ),
        ReleaseNote(
            version: "1.2.1",
            year: 2026,
            month: 10,
            day: 17,
            notes: "Opening FitFight no longer sometimes freezes on a blank Fights screen."
        ),
        ReleaseNote(
            version: "1.2.1",
            year: 2026,
            month: 10,
            day: 16,
            notes: "Creating your own companion looks calmer: the step you are on uses the usual card, without the yellow border."
        ),
        ReleaseNote(
            version: "1.2.1",
            year: 2026,
            month: 10,
            day: 16,
            notes: "Tap someone's name to open their Player card: your record against them in every Fight, 1v1 or group, your steps compared since you became friends, and your Fights together. Block is gone; Report stays. The flame next to Fights is your 10K streak, the days in a row you walked 10,000 steps."
        ),
        ReleaseNote(
            version: "1.2.1",
            year: 2026,
            month: 10,
            day: 16,
            notes: "The heading of New is now in French when your phone is in French."
        ),
        ReleaseNote(
            version: "1.2.1",
            year: 2026,
            month: 10,
            day: 16,
            notes: "Each fight now has its own picture at the top: everyone's companions running together, drawn for your fight. A new picture comes about an hour after someone joins or changes their companion."
        ),
        ReleaseNote(
            version: "1.2.1",
            year: 2026,
            month: 10,
            day: 16,
            notes: "If someone hasn’t synced when a fight ends, their last synced steps now count instead of a forfeit, and the fight ends as soon as nobody missing can change the result. Fights you make and friend fights wait for everyone’s final steps; fights everyone is invited to and Fight Marc close 24 hours after the end. Owners can change this in Edit fight, except for fights everyone is invited to and Fight Marc."
        ),
        ReleaseNote(
            version: "1.2.1",
            year: 2026,
            month: 10,
            day: 16,
            notes: "A new way to create your own companion, all on one page: describe it, pick the words, pick a portrait, name it. After you describe your animal, we suggest three richer versions or ask about a missing detail. While it draws, play Snake and try to beat the record of every player, or tap Notify me and close the app; the notification opens your character. Paying now shows a single loader."
        ),
        ReleaseNote(
            version: "1.2.1",
            year: 2026,
            month: 10,
            day: 16,
            notes: "When you open FitFight, it can now show a short tip, like how to start your first fight or make your own character. Tap the button to try it, or Not now to close it."
        ),
        ReleaseNote(
            version: "1.2.1",
            year: 2026,
            month: 10,
            day: 16,
            notes: "Repeating fights: History now opens with the rounds, racers, steps walked together and your place in each round, in gold, silver and bronze when you made the podium; tap one to see that round. Then an all-time leaderboard of wins, podiums and steps, and records showing who holds the best day and best round, with your own best under each, plus the closest finish and biggest win. Each past round shows the top 3 and you, with Show all for everyone."
        ),
        ReleaseNote(
            version: "1.2.1",
            year: 2026,
            month: 10,
            day: 16,
            notes: "The top of Fights now shows how many of your live fights you lead, and New states the rule: Steps, highest total wins."
        ),
        ReleaseNote(
            version: "1.2.1",
            year: 2026,
            month: 10,
            day: 16,
            notes: "Trophies now count every round each player has won in a fight, not only rounds won in a row. Everyone who has won a round shows a trophy, with ×N for more than one."
        ),
        ReleaseNote(
            version: "1.2.1",
            year: 2026,
            month: 10,
            day: 16,
            notes: "When Apple Health wakes FitFight in the background, your fights now refresh as soon as you open the app, instead of showing standings from the wake."
        ),
        ReleaseNote(
            version: "1.2.1",
            year: 2026,
            month: 10,
            day: 15,
            notes: "Friends: you now have a Steps fight with each friend that runs the whole calendar month and starts again on the 1st. Tap Friends at the top of Fights to see them, answer requests, and add friends."
        ),
        ReleaseNote(
            version: "1.2.1",
            year: 2026,
            month: 10,
            day: 15,
            notes: "New ideas for your own companion, each in one short line: a 70s hippie orangutan, a pirate parrot, a diva flamingo, a cowboy pig and a furious chihuahua."
        ),
        ReleaseNote(
            version: "1.2.1",
            year: 2026,
            month: 10,
            day: 15,
            notes: "Custom characters now stand on their own like every other character, at the same size, without a circle around them."
        ),
        ReleaseNote(
            version: "1.2.1",
            year: 2026,
            month: 10,
            day: 15,
            notes: "Name your own companion: pick one of four name and line ideas written for your character, change it, or write your own, and ask for four more. Your companion’s name and line now show on your profile, and your friends’ companions show theirs on their profiles."
        ),
        ReleaseNote(
            version: "1.2.1",
            year: 2026,
            month: 10,
            day: 15,
            notes: "You can now change your fight’s code in Edit. Pick 4 to 12 letters or numbers that no other fight uses."
        ),
        ReleaseNote(
            version: "1.2.1",
            year: 2026,
            month: 10,
            day: 15,
            notes: "New post has Everyone or Choose. Everyone sends it to your friends and every fight you’re in. Choose lets you pick My friends and fights, so you can leave your work fight out. Friends see these posts on Feed, marked Friends."
        ),
        ReleaseNote(
            version: "1.2.1",
            year: 2026,
            month: 10,
            day: 15,
            notes: "When a repeating fight starts a new round, the fight now shows your result from the last round at the top. Tap it to open History, or ✕ to hide it."
        ),
        ReleaseNote(
            version: "1.2.1",
            year: 2026,
            month: 10,
            day: 15,
            notes: "FitFight opens straight to the fights you saw last time, even without internet, and updates them in the background. If it can’t update, it says so."
        ),
        ReleaseNote(
            version: "1.2.1",
            year: 2026,
            month: 10,
            day: 14,
            notes: "On a slow connection, refreshing now gives up after 10 seconds instead of 30, so Try again shows sooner."
        ),
        ReleaseNote(
            version: "1.2.1",
            year: 2026,
            month: 10,
            day: 14,
            notes: "Fight Marc: when you sign up, you can start a 30-day Steps fight against Marc, FitFight's founder. It starts again every 30 days."
        ),
        ReleaseNote(
            version: "1.1.3",
            year: 2026,
            month: 10,
            day: 14,
            notes: "Trophies now follow each finished round’s winner: History shows the trophy next to who won that round, and finished fights show one on their winner. ×N still counts rounds won in a row."
        ),
        ReleaseNote(
            version: "1.1.3",
            year: 2026,
            month: 10,
            day: 14,
            notes: "Steps sync faster and wake your phone less: each day is read once for all your fights, and FitFight now uploads only your Steps."
        ),
        ReleaseNote(
            version: "1.1.3",
            year: 2026,
            month: 10,
            day: 14,
            notes: "Past now shows every finished round of a repeating fight with its dates, and tapping one opens that round’s result."
        ),
        ReleaseNote(
            version: "1.1.3",
            year: 2026,
            month: 10,
            day: 14,
            notes: "Free characters now come from invites. When a friend you invite connects Apple Health, you each get one. New accounts no longer get one on their own."
        ),
        ReleaseNote(
            version: "1.1.3",
            year: 2026,
            month: 10,
            day: 14,
            notes: "A free character can also unlock any Special, and the companion picker shows how many you have."
        ),
        ReleaseNote(
            version: "1.1.3",
            year: 2026,
            month: 10,
            day: 14,
            notes: "During sign-up, you now connect Apple Health before you choose your companion."
        ),
        ReleaseNote(
            version: "1.1.3",
            year: 2026,
            month: 10,
            day: 13,
            notes: "Your own characters no longer sit on a grey square: their transparent background shows the card behind them."
        ),
        ReleaseNote(
            version: "1.1.3",
            year: 2026,
            month: 10,
            day: 13,
            notes: "Everyone's animal now shows in full body in standings, Feed and Profile, and from head to waist on the Fights cards, instead of a round face crop."
        ),
        ReleaseNote(
            version: "1.1.3",
            year: 2026,
            month: 10,
            day: 13,
            notes: "TestFlight builds now tell everyone except admins that FitFight is on the App Store, with a button to open it."
        ),
        ReleaseNote(
            version: "1.1.3",
            year: 2026,
            month: 10,
            day: 12,
            notes: "Free characters: create a custom companion with a free character. Pick an idea or describe your own animal, even during sign-up, and keep going while it is drawn."
        ),
        ReleaseNote(
            version: "1.1.3",
            year: 2026,
            month: 10,
            day: 12,
            notes: "On the companion stage, swiping back now brings the animal in from the left, instead of flying it across the screen from the right."
        ),
        ReleaseNote(
            version: "1.1.3",
            year: 2026,
            month: 10,
            day: 12,
            notes: "On a slow connection, refreshing now stops after 30 seconds and shows Try again instead of spinning."
        ),
        ReleaseNote(
            version: "1.1.3",
            year: 2026,
            month: 10,
            day: 12,
            notes: "FitFight now asks once for the Apple Health activity types added since you connected, so all your activity syncs."
        ),
        ReleaseNote(
            version: "1.1.3",
            year: 2026,
            month: 10,
            day: 12,
            notes: "Background sync does less work: one upload covers every Apple Health update, at most once every 15 minutes."
        ),
        ReleaseNote(
            version: "1.1.3",
            year: 2026,
            month: 10,
            day: 12,
            notes: "Specials are no longer one of a kind: anyone can buy any Special, and you can collect as many as you like. Each one is bought once and stays yours."
        ),
        ReleaseNote(
            version: "1.1.3",
            year: 2026,
            month: 10,
            day: 11,
            notes: "Specials are new: 30 one-of-a-kind animals in five series, each with five step poses."
        ),
        ReleaseNote(
            version: "1.1.3",
            year: 2026,
            month: 10,
            day: 11,
            notes: "The Yours tab in the animal picker is now your collection: your Special, the characters you created, and your current animal, with Create your own at the end. Writing a free text-only animal is gone. If you already have one, you keep it."
        ),
        ReleaseNote(
            version: "1.1.3",
            year: 2026,
            month: 10,
            day: 11,
            notes: "A paid character now starts with three portraits to choose from. Pick your favourite and FitFight draws its five fitness poses, even with the app closed, then notifies you when it is ready."
        ),
        ReleaseNote(
            version: "1.1.3",
            year: 2026,
            month: 10,
            day: 11,
            notes: "Your profile picture is now always your companion. Photo uploads are gone."
        ),
        ReleaseNote(
            version: "1.1.3",
            year: 2026,
            month: 10,
            day: 11,
            notes: "Specials are back in the animal picker: 40 one-of-a-kind animals, each owned by only one person."
        ),
        ReleaseNote(
            version: "1.1.3",
            year: 2026,
            month: 10,
            day: 10,
            notes: "You can now change your companion from the levels drawer: tap it on Fights, then choose Change animal."
        ),
        ReleaseNote(
            version: "1.1.3",
            year: 2026,
            month: 10,
            day: 6,
            notes: "You can now leave any fight you joined. If you created it, pick who takes over first, or delete it if you are the only one in it."
        ),
        ReleaseNote(
            version: "1.1.3",
            year: 2026,
            month: 10,
            day: 5,
            notes: "Profile shows your fight record in color every time, instead of sometimes as plain wins out of fights played."
        ),
        ReleaseNote(
            version: "1.1.3",
            year: 2026,
            month: 9,
            day: 29,
            notes: "On the beta, a Beta bar now sits at the top of the app. Tap it to open Beta testing in Profile and get back to the App Store version."
        ),
        ReleaseNote(
            version: "1.1.3",
            year: 2026,
            month: 9,
            day: 29,
            notes: "Fights shows today's steps as soon as you open the app instead of a dash, then updates them from Apple Health. Before the first read of the day, it shows Synchronizing your steps."
        ),
        ReleaseNote(
            version: "1.1.3",
            year: 2026,
            month: 9,
            day: 29,
            notes: "The You tab is now called Profile."
        ),
        ReleaseNote(
            version: "1.1.3",
            year: 2026,
            month: 9,
            day: 28,
            notes: "When a new FitFight version is out, a notice at the top offers the update, at most once every three days. Close it to keep using your current version. The app no longer locks until you update."
        ),
        ReleaseNote(
            version: "1.1.3",
            year: 2026,
            month: 9,
            day: 28,
            notes: "Tap your companion on Fights to see its five levels: each pose, the steps it starts at, and how many more steps you need today for the next one."
        ),
        ReleaseNote(
            version: "1.1.2",
            year: 2026,
            month: 9,
            day: 28,
            notes: "Tap your companion on Fights to see its five levels: each pose, the steps it starts at, and how many more steps you need today for the next one."
        ),
        ReleaseNote(
            version: "1.1.2",
            year: 2026,
            month: 9,
            day: 26,
            notes: "Fight charts now show the top four plus you. Tap a name under Line, Bars, Histogram or Pace to add or hide that person. Oval still shows everyone."
        ),
        ReleaseNote(
            version: "1.1.2",
            year: 2026,
            month: 9,
            day: 26,
            notes: "Your animal now changes with today's steps: armchair under 3k, yawning to 6k, relaxed to 10k, fit to 15k and fully muscled after that. Works for all 12 regular animals. Specials and paid characters are hidden for now."
        ),
        ReleaseNote(
            version: "1.1.2",
            year: 2026,
            month: 9,
            day: 26,
            notes: "Steps and fights update right after you open the app instead of waiting for your full Apple Health history to upload, and Fights shows Syncing… until today’s steps arrive. You opens instantly with your last numbers, and Dashboard shows your Steps straight away. Edit profile has Profile visibility and Share Steps history again, so friends you share with see your stats and fighter."
        ),
        ReleaseNote(
            version: "1.1.2",
            year: 2026,
            month: 9,
            day: 26,
            notes: "Choosing a companion is now a big swipeable stage, with a grid button to see them all. Tabs are All, Specials and Yours, and onboarding uses the same stage."
        ),
        ReleaseNote(
            version: "1.1.2",
            year: 2026,
            month: 9,
            day: 25,
            notes: "Animal cards in the picker are all the same size now, whatever the name length."
        ),
        ReleaseNote(
            version: "1.1.2",
            year: 2026,
            month: 9,
            day: 25,
            notes: "Current fights show as cards: your lead or gap, everyone’s avatars, your place, and a gold bar with the day and time left."
        ),
        ReleaseNote(
            version: "1.1.2",
            year: 2026,
            month: 9,
            day: 25,
            notes: "Repeating fights show a trophy next to the previous round’s winner, with ×N for rounds won in a row."
        ),
        ReleaseNote(
            version: "1.1.2",
            year: 2026,
            month: 9,
            day: 25,
            notes: "You shows today’s Steps against your daily average, this week, your record and best day, each Apple Health sport by day, week or month, and your friends. New Dashboard and Settings screens. Friend profiles show both companions with the one-on-one score above them."
        ),
        ReleaseNote(
            version: "1.1.2",
            year: 2026,
            month: 9,
            day: 25,
            notes: "You can comment on open Feedback requests from their detail page. Sort your fights by start, end, or how far ahead you are."
        ),
        ReleaseNote(
            version: "1.1.2",
            year: 2026,
            month: 9,
            day: 24,
            notes: "Create your own animal with one Apple purchase. Its five fitness images change with your daily Steps."
        ),
        ReleaseNote(
            version: "1.1.2",
            year: 2026,
            month: 9,
            day: 23,
            notes: "Apple Health syncs detailed activity and workout history, including late changes and deletions. Fight Steps still use Apple’s merged total."
        ),
        ReleaseNote(
            version: "1.1.2",
            year: 2026,
            month: 9,
            day: 23,
            notes: "A livelier first Fight: choose your companion, reveal your steps, find a Fight, and set reminders in six simple steps."
        ),
        ReleaseNote(
            version: "1.1.2",
            year: 2026,
            month: 9,
            day: 23,
            notes: "40 Specials: one-of-a-kind animal companions, each with its own funny line. Buy one through Apple and keep it, even when you switch animals."
        ),
        ReleaseNote(
            version: "1.1.2",
            year: 2026,
            month: 9,
            day: 23,
            notes: "Tap outside an entry to close the keyboard. Sort Current Fights by end or start time and see each exact deadline."
        ),
        ReleaseNote(
            version: "1.1.2",
            year: 2026,
            month: 9,
            day: 23,
            notes: "Scrolling screens keep a clear top header, so section titles and cards no longer show behind the iPhone status bar or the version line on You."
        ),
        ReleaseNote(
            version: "1.1.2",
            year: 2026,
            month: 9,
            day: 23,
            notes: "If you stay on an older TestFlight build, an update toast returns at most once every three days."
        ),
        ReleaseNote(
            version: "1.1.2",
            year: 2026,
            month: 9,
            day: 21,
            notes: "Long companion names now fit on You, keeping both customization buttons fully visible."
        ),
        ReleaseNote(
            version: "1.1.2",
            year: 2026,
            month: 9,
            day: 20,
            notes: "Choose every notification separately or pause them all. Reactions and optional feed updates arrive in one evening summary. Fight reminders are clearer, use usernames, and can show post photos."
        ),
        ReleaseNote(
            version: "1.1.2",
            year: 2026,
            month: 9,
            day: 19,
            notes: "Generated images stay available in your account, even when you close the app before generation finishes."
        ),
        ReleaseNote(
            version: "1.1.2",
            year: 2026,
            month: 9,
            day: 19,
            notes: "Signing in with Google opens the FitFight account that already uses that email, including Sign in with Apple."
        ),
        ReleaseNote(
            version: "1.1.2",
            year: 2026,
            month: 9,
            day: 19,
            notes: "Google sign-in has a cleaner button with centered text and sizing that matches Sign in with Apple."
        ),
        ReleaseNote(
            version: "1.1.2",
            year: 2026,
            month: 9,
            day: 19,
            notes: "Sign in or create your FitFight account with Google. Sign in with Apple is still available."
        ),
        ReleaseNote(
            version: "1.1.2",
            year: 2026,
            month: 9,
            day: 19,
            notes: "Suggested fights use compact invitation cards. Tap a card to see the details before joining."
        ),
        ReleaseNote(
            version: "1.1.2",
            year: 2026,
            month: 9,
            day: 19,
            notes: "Comments are easier to scan with bold names, lighter text, and tighter spacing. Reactions start on the left, ranked by votes, and the reply bar stays aligned."
        ),
        ReleaseNote(
            version: "1.1.2",
            year: 2026,
            month: 9,
            day: 19,
            notes: "Feed comments are more compact, with hearts to like replies, a simpler composer, and quick emoji reactions without sorting tabs."
        ),
        ReleaseNote(
            version: "1.1.2",
            year: 2026,
            month: 9,
            day: 19,
            notes: "Find feedback with one filter button. See features and bugs together, sort by votes or date, and browse archived posts. Delete your own feedback; admins can archive, reopen, or delete any post."
        ),
        ReleaseNote(
            version: "1.1.2",
            year: 2026,
            month: 9,
            day: 19,
            notes: "The new Details tab shows each fight's schedule, time zone, creator, and participant count. Sharing, invite links, and fight codes are all there too."
        ),
        ReleaseNote(
            version: "1.1.2",
            year: 2026,
            month: 9,
            day: 19,
            notes: "Fight notifications open the exact round they refer to, even when the next round has already started."
        ),
        ReleaseNote(
            version: "1.1.2",
            year: 2026,
            month: 9,
            day: 19,
            notes: "The comment Send button turns green as soon as you type. Empty or spaces-only comments keep it gray and disabled."
        ),
        ReleaseNote(
            version: "1.1.2",
            year: 2026,
            month: 9,
            day: 18,
            notes: "Generate companion avatars, five fitness levels, and group photos. See your credits, return to interrupted generations, and keep your images in your account."
        ),
        ReleaseNote(
            version: "1.1.2",
            year: 2026,
            month: 9,
            day: 18,
            notes: "Fight status labels follow your language immediately, even when a refresh fails. Fight names and user-written stakes stay exactly as entered."
        ),
        ReleaseNote(
            version: "1.1.2",
            year: 2026,
            month: 9,
            day: 18,
            notes: "Language changes keep your iPhone’s regional formats and preserve unfinished fights and posts."
        ),
        ReleaseNote(
            version: "1.1.2",
            year: 2026,
            month: 9,
            day: 17,
            notes: "Choose your language and appearance in You → Preferences. Your choices are saved to your account. Find notification settings, beta access, and your installed app details in the same place."
        ),
        ReleaseNote(
            version: "1.1.2",
            year: 2026,
            month: 9,
            day: 17,
            notes: "Companion descriptions stay saved when you change animals. Browse habitats and reuse your saved descriptions from Yours."
        ),
        ReleaseNote(
            version: "1.1.2",
            year: 2026,
            month: 9,
            day: 17,
            notes: "Type @ to tag someone in a post or comment. They get a FitFight notification with your name."
        ),
        ReleaseNote(
            version: "1.1.2",
            year: 2026,
            month: 9,
            day: 17,
            notes: "A refreshed App Store description explaining how to start a private step challenge and follow the standings."
        ),
        ReleaseNote(
            version: "1.1.1",
            year: 2026,
            month: 9,
            day: 17,
            notes: "Make it yours opens your animal description, ready to edit and save. Use Change animal to choose another companion anytime."
        ),
        ReleaseNote(
            version: "1.1.1",
            year: 2026,
            month: 9,
            day: 17,
            notes: "Feedback keeps loading correctly when you leave a request while it is being deleted."
        ),
        ReleaseNote(
            version: "1.1.1",
            year: 2026,
            month: 9,
            day: 17,
            notes: "Admins can delete a feedback request from its menu after confirming."
        ),
        ReleaseNote(
            version: "1.1.1",
            year: 2026,
            month: 9,
            day: 17,
            notes: "Comment refreshes are more reliable after connection errors. Live updates no longer interrupt loading more comments."
        ),
        ReleaseNote(
            version: "1.1.1",
            year: 2026,
            month: 9,
            day: 17,
            notes: "You can open the TestFlight beta or return to the App Store from You → Settings. Before switching, see how installing the beta replaces the app and keeps accounts, fights, and progress in a separate database."
        ),
        ReleaseNote(
            version: "1.1.1",
            year: 2026,
            month: 9,
            day: 17,
            notes: "Reactions swipe horizontally, with a visible like button and any emoji. Charts refresh without losing your selection and keep missing history clear. Comments load reliably, and notification failures no longer interrupt saved fights."
        ),
        ReleaseNote(
            version: "1.1.1",
            year: 2026,
            month: 9,
            day: 17,
            notes: "The slide haptics lab has a Custom option for tuning rumble, pulses, ramp shapes, the finishing hit, and confirmation distance. Your settings save automatically on this phone."
        ),
        ReleaseNote(
            version: "1.1.1",
            year: 2026,
            month: 9,
            day: 17,
            notes: "Slide to start builds from soft feedback to full-strength vibration, with a heavy finish even on a quick swipe. The 20 haptic tests now have wider ramps and a 0-100 scale."
        ),
        ReleaseNote(
            version: "1.1.1",
            year: 2026,
            month: 9,
            day: 17,
            notes: "Feedback no longer shows a duplicate button above the bottom tabs. Use the plus at the top to add a request."
        ),
        ReleaseNote(
            version: "1.1.1",
            year: 2026,
            month: 9,
            day: 17,
            notes: "Live feed updates keep loaded comments in place and refresh posts reliably while scrolling. Broadcast posts now update live too."
        ),
        ReleaseNote(
            version: "1.1.1",
            year: 2026,
            month: 9,
            day: 17,
            notes: "Comments and reactions refresh live. Feed loads ten posts at a time and loads more as you scroll. Pull down to fetch the latest posts. Notifications open the exact post. You now has Activity with posts, comments, reactions and timestamped membership history."
        ),
        ReleaseNote(
            version: "1.1.1",
            year: 2026,
            month: 9,
            day: 17,
            notes: "Website download and invitation links open the App Store. The staging website keeps TestFlight access for beta testers."
        ),
        ReleaseNote(
            version: "1.1.1",
            year: 2026,
            month: 9,
            day: 16,
            notes: "Posts and comments in another language now have a translation icon beside their actions on iOS 17.4 or later."
        ),
        ReleaseNote(
            version: "1.1.1",
            year: 2026,
            month: 9,
            day: 18,
            notes: "Joining a suggested Fight now syncs your steps. Profile history opens the selected round, and Feedback comment counts open the discussion."
        ),
        ReleaseNote(
            version: "1.1.1",
            year: 2026,
            month: 9,
            day: 18,
            notes: "Profiles now show the Fights you both still belong to. Leaving a Fight removes it from Fights together."
        ),
        ReleaseNote(
            version: "1.1.1",
            year: 2026,
            month: 9,
            day: 17,
            notes: "Suggested Fight invitations stay joinable, and rematches keep their original number of days across clock changes. Private Fight history protects participant identities."
        ),
        ReleaseNote(
            version: "1.1.1",
            year: 2026,
            month: 9,
            day: 17,
            notes: "Profiles now include Friends, private sharing controls, Fight records and head-to-head rivalries. Tap a person to open their profile or challenge them. Suggested public Fights are optional at the end of onboarding."
        ),
        ReleaseNote(
            version: "1.1.1",
            year: 2026,
            month: 9,
            day: 16,
            notes: "Feed comments can be sorted by most comments or most recent. Most comments is the default."
        ),
        ReleaseNote(
            version: "1.1.1",
            year: 2026,
            month: 9,
            day: 16,
            notes: "The Feed can show a post to everyone signed in, not only people in your fights."
        ),
        ReleaseNote(
            version: "1.1.1",
            year: 2026,
            month: 9,
            day: 16,
            notes: "Opening FitFight invites you to the shared Steps fight and any suggested fights. They show on New. You get a notification with the name, no scores, and you can accept when you are ready."
        ),
        ReleaseNote(
            version: "1.1.1",
            year: 2026,
            month: 9,
            day: 16,
            notes: "Bars, line, histogram, and pace now use the same confirmed Fight scores as the oval. A teammate without daily history is a gap, not a blank graph."
        ),
        ReleaseNote(
            version: "1.1.1",
            year: 2026,
            month: 9,
            day: 17,
            notes: "Your time zone stays fixed when you travel and can be changed in Edit profile. Custom Fights let you choose their time zone. Profile statistics refresh after Health sync, and Feedback comment counts open the discussion."
        ),
        ReleaseNote(
            version: "1.1.1",
            year: 2026,
            month: 9,
            day: 17,
            notes: "Profiles now show your best recorded step day, weekly averages, activity-level distribution and streaks. Shared statistics respect your chosen audience and history period."
        ),
        ReleaseNote(
            version: "1.1.1",
            year: 2026,
            month: 9,
            day: 17,
            notes: "Profile history keeps private Fight participants hidden and opens the selected round. Scheduled Fight records and rematch durations are now preserved."
        ),
        ReleaseNote(
            version: "1.1.1",
            year: 2026,
            month: 9,
            day: 17,
            notes: "Profiles now include Friends, private sharing controls, Fight records and head-to-head rivalries. Tap a person to open their profile or challenge them. Suggested public Fights are optional at the end of onboarding."
        ),
        ReleaseNote(
            version: "1.1.1",
            year: 2026,
            month: 9,
            day: 15,
            notes: "Fight charts and standings now use the same confirmed steps. Charts exclude activity outside the Fight, update with late corrections, and show missing history clearly."
        ),
        ReleaseNote(
            version: "1.1.1",
            year: 2026,
            month: 9,
            day: 15,
            notes: "Feedback has one ranked list with compact Top, Features, and Bugs tabs. The extra tab row is gone, and plus opens New request directly."
        ),
        ReleaseNote(
            version: "1.1.1",
            year: 2026,
            month: 9,
            day: 15,
            notes: "Standings refresh automatically when another participant syncs. Rankings use confirmed scores for everyone."
        ),
        ReleaseNote(
            version: "1.1.1",
            year: 2026,
            month: 9,
            day: 15,
            notes: "TestFlight updates no longer block the app. Cancel to keep using FitFight, and the same update will stay dismissed."
        ),
        ReleaseNote(
            version: "1.1.1",
            year: 2026,
            month: 9,
            day: 15,
            notes: "Reopening the app no longer waits for profile loading after your saved session refreshes."
        ),
        ReleaseNote(
            version: "1.1.1",
            year: 2026,
            month: 9,
            day: 15,
            notes: "See who reacted to a post. Posts with comments now open their comments automatically."
        ),
        ReleaseNote(
            version: "1.1.1",
            year: 2026,
            month: 9,
            day: 15,
            notes: "Reactions update immediately and recover if saving fails. Refresh uses one spinner, New opens faster, and restoring your session no longer flashes sign-in. Photos and sign-out are more reliable."
        ),
        ReleaseNote(
            version: "1.1.0",
            year: 2026,
            month: 9,
            day: 15,
            notes: "Tap a Feed or fight photo to open it. A tall photo no longer covers the caption field, so you can type after you add one."
        ),
        ReleaseNote(
            version: "1.1.0",
            year: 2026,
            month: 9,
            day: 15,
            notes: "The version line is only on You. Fights, New, Feed, and Feedback no longer show it at the top."
        ),
        ReleaseNote(
            version: "1.1.0",
            year: 2026,
            month: 9,
            day: 15,
            notes: "The Update screen no longer appears from a leftover version check while TestFlight is still publishing."
        ),
        ReleaseNote(
            version: "1.1.0",
            year: 2026,
            month: 9,
            day: 15,
            notes: "Tabs are Fights, New, Feed, Feedback, You. Fight-feed lock-screen alerts name the person, never scores. Turn posts, comments, replies, and reactions on or off under You → Settings."
        ),
        ReleaseNote(
            version: "1.0.1",
            year: 2026,
            month: 9,
            day: 15,
            notes: "Tabs are Fights, New, Feed, Feedback, You. Fight-feed lock-screen alerts name the person, never scores. Turn posts, comments, replies, and reactions on or off under You → Settings."
        ),
        ReleaseNote(
            version: "1.0.0",
            year: 2026,
            month: 9,
            day: 15,
            notes: "The version line is only on You. Fights, New, Feed, and Feedback no longer show it at the top."
        ),
        ReleaseNote(
            version: "1.0.0",
            year: 2026,
            month: 9,
            day: 15,
            notes: "You can get alerts when someone posts, comments, replies, or reacts in a fight. Turn each one on or off under You → Settings → Notifications."
        ),
        ReleaseNote(
            version: "1.0.0",
            year: 2026,
            month: 9,
            day: 15,
            notes: "You is now the last tab: Fights, New, Feed, Feedback, You."
        ),
        ReleaseNote(
            version: "1.0.0",
            year: 2026,
            month: 9,
            day: 15,
            notes: "Invited on Fights now shows how many invitations are waiting. The number hides when there are none."
        ),
        ReleaseNote(
            version: "1.0.0",
            year: 2026,
            month: 9,
            day: 15,
            notes: "Edit fight now keeps the version and header tight at the top, and the recap names your opponents instead of showing join instructions."
        ),
        ReleaseNote(
            version: "1.0.0",
            year: 2026,
            month: 9,
            day: 15,
            notes: "Feed and Feedback now have separate tabs: Fights, New, You, Feed, Feedback."
        ),
        ReleaseNote(
            version: "1.0.0",
            year: 2026,
            month: 9,
            day: 15,
            notes: "FitFight has a new green and beige double-F app icon."
        ),
        ReleaseNote(
            version: "1.0.0",
            year: 2026,
            month: 9,
            day: 15,
            notes: "Choose a companion from a grid of animals, or Custom. Custom is one description: species, breed, accessories, colors."
        ),
        ReleaseNote(
            version: "1.0.0",
            year: 2026,
            month: 9,
            day: 15,
            notes: "Editing a fight now opens the same summary as creating one. Change jumps to that part, then back. If you created it, Delete at the bottom ends the fight."
        ),
        ReleaseNote(
            version: "1.0.0",
            year: 2026,
            month: 9,
            day: 15,
            notes: "Feedback is the last tab: Fights, New, You, Feedback. Feed is the same fight posts list, with the fight picker when you post."
        ),
        ReleaseNote(
            version: "1.0.0",
            year: 2026,
            month: 9,
            day: 15,
            notes: "Tapping an animal keeps that character on screen with its own poses. Other animals no longer show the hiking goat pictures."
        ),
        ReleaseNote(
            version: "1.0.0",
            year: 2026,
            month: 9,
            day: 15,
            notes: "A fight you just created stays on your list even if the refresh failed."
        ),
        ReleaseNote(
            version: "1.0.0",
            year: 2026,
            month: 9,
            day: 14,
            notes: "Take Photo and Photo Library now open after you tap Media."
        ),
        ReleaseNote(
            version: "1.0.0",
            year: 2026,
            month: 9,
            day: 14,
            notes: "A failed Apple Health sync now shows why, in ember, with a Retry pill instead of Connected."
        ),
        ReleaseNote(
            version: "1.0.0",
            year: 2026,
            month: 9,
            day: 14,
            notes: "Choosing a companion now shows five effort poses. Weekly movement changes the pose; you can set sport, breed, and mood."
        ),
        ReleaseNote(
            version: "1.0.0",
            year: 2026,
            month: 9,
            day: 14,
            notes: "Posting to several fights now shows once on Feed, with those fight names or Public."
        ),
        ReleaseNote(
            version: "1.0.0",
            year: 2026,
            month: 9,
            day: 14,
            notes: "New can start a fight, join one, or post. Suggested fights sit under those choices."
        ),
        ReleaseNote(
            version: "1.0.0",
            year: 2026,
            month: 9,
            day: 14,
            notes: "Bugs & requests can include a photo, a video, or any file."
        ),
        ReleaseNote(
            version: "1.0.0",
            year: 2026,
            month: 9,
            day: 14,
            notes: "You can take a photo with the camera when you add Media, not only pick one from the library."
        ),
        ReleaseNote(
            version: "1.0.0",
            year: 2026,
            month: 9,
            day: 14,
            notes: "Posting from a fight’s Feed starts on that fight. You can still add other channels."
        ),
        ReleaseNote(
            version: "1.0.0",
            year: 2026,
            month: 9,
            day: 14,
            notes: "Every day so far opens on the oval. Bars show a small companion next to each name. Heat, stack, and rings are gone."
        ),
        ReleaseNote(
            version: "1.0.0",
            year: 2026,
            month: 9,
            day: 14,
            notes: "Tap a photo in Feed to see it full screen."
        ),
        ReleaseNote(
            version: "1.0.0",
            year: 2026,
            month: 9,
            day: 14,
            notes: "Tapping an animal saves that companion for everyone. If you have not chosen one yet, FitFight will ask you to pick."
        ),
        ReleaseNote(
            version: "1.0.0",
            year: 2026,
            month: 9,
            day: 14,
            notes: "Two-word companion names now capitalize both words, like Red Panda."
        ),
        ReleaseNote(
            version: "1.0.0",
            year: 2026,
            month: 9,
            day: 14,
            notes: "If you created a fight, Edit lets you change private or public, the title, the loser action, the duration, whether it repeats, who is in it, and kick people out."
        ),
        ReleaseNote(
            version: "1.0.0",
            year: 2026,
            month: 9,
            day: 14,
            notes: "You can post from a fight’s Feed, not only from the main Feed tab."
        ),
        ReleaseNote(
            version: "1.0.0",
            year: 2026,
            month: 9,
            day: 14,
            notes: "You can still use FitFight when you’re offline. The update screen only appears when an update is actually required, not when the version check can’t reach the internet."
        ),
        ReleaseNote(
            version: "1.0.0",
            year: 2026,
            month: 9,
            day: 14,
            notes: "Crashes are now reported so we can fix them. Reports do not include Apple Health or Steps."
        ),
        ReleaseNote(
            version: "1.0.0",
            year: 2026,
            month: 9,
            day: 14,
            notes: "Slide to start now ticks like a switch as you drag, instead of buzzing the whole time."
        ),
        ReleaseNote(
            version: "1.0.0",
            year: 2026,
            month: 9,
            day: 14,
            notes: "Apple Health Steps still syncs even if extra workout details fail. You shows the real server or network error instead of only Sync failed, and no longer labels a failed sync as Connected."
        ),
        ReleaseNote(
            version: "1.0.0",
            year: 2026,
            month: 9,
            day: 14,
            notes: "Photos and profile pictures now show up much faster. They stay on the phone after the first load, so Feed, Fights and You don’t sit on empty boxes."
        ),
        ReleaseNote(
            version: "1.0.0",
            year: 2026,
            month: 9,
            day: 13,
            notes: "Feed photos keep their original shape and fill the post width. A wide photo stays short, a tall one stays tall. Nothing is cropped to a fixed frame."
        ),
        ReleaseNote(
            version: "1.0.0",
            year: 2026,
            month: 9,
            day: 13,
            notes: "Send to Cursor includes the phone details from your device. Bugs & requests still hides them on the board."
        ),
        ReleaseNote(
            version: "1.0.0",
            year: 2026,
            month: 9,
            day: 13,
            notes: "Your selected companion now appears as your avatar across You, fights and Feed. Apple Health details stay behind More settings. Choose Custom when creating a fight to set exact start and end dates and times."
        ),
        ReleaseNote(
            version: "1.0.0",
            year: 2026,
            month: 9,
            day: 13,
            notes: "Posting is simpler: choose one or more channels from Feed and add photos or a video with Media. Post headers pair the time with a plain channel label, fight links are always available, and the bottom tabs have more breathing room. Charts show scales and exact daily steps, with tap and slide inspection, corrected avatars and rounded stacks. Invitations separate the rules and round choices, with clear tap buttons."
        ),
        ReleaseNote(
            version: "1.0.0",
            year: 2026,
            month: 9,
            day: 13,
            notes: "Fights takes less space: a smaller companion, today’s steps, and Current, Invited and Past filters. Fight details bring standings below your score, put the loser’s action under the title, and keep codes and links in Share. Countdowns stay simple until the finish is close."
        ),
        ReleaseNote(
            version: "1.0.0",
            year: 2026,
            month: 9,
            day: 13,
            notes: "Meet your walking companion. Fights shows today’s Apple Health steps, fight details use a clearer score layout, and New and You share the Companion look. Try the stock animals in You; this design-preview choice lasts for the current session."
        ),
        ReleaseNote(
            version: "1.0.0",
            year: 2026,
            month: 9,
            day: 13,
            notes: "Feed lists posts from fights you’re in, not Public. Plus posts to those fights. Bugs & requests no longer shows device details."
        ),
        ReleaseNote(
            version: "1.0.0",
            year: 2026,
            month: 9,
            day: 13,
            notes: "The website now uses the centered FitFight logo with a transparent background in browser tabs."
        ),
        ReleaseNote(
            version: "1.0.0",
            year: 2026,
            month: 9,
            day: 13,
            notes: "Internal TestFlight build so the update overlay can be checked from 188."
        ),
        ReleaseNote(
            version: "1.0.0",
            year: 2026,
            month: 9,
            day: 13,
            notes: "The update screen is the full overlay again. Internal TestFlight latest no longer asks you to update; Friends stay on the public build."
        ),
        ReleaseNote(
            version: "1.0.0",
            year: 2026,
            month: 9,
            day: 12,
            notes: "Plus starts with no destination: pick Public or a fight. Public posts and fight posts look different. You can edit or delete your own posts. Tags are people you’ve already finished a fight with."
        ),
        ReleaseNote(
            version: "1.0.0",
            year: 2026,
            month: 9,
            day: 12,
            notes: "You can file Bugs & requests again. Creating one no longer fails with an internal error."
        ),
        ReleaseNote(
            version: "1.0.0",
            year: 2026,
            month: 9,
            day: 12,
            notes: "Send to Cursor now shows a real error if the agent can’t start, instead of a blank 502."
        ),
        ReleaseNote(
            version: "1.0.0",
            year: 2026,
            month: 9,
            day: 12,
            notes: "Fights, the challenge page, and stats now show everyone’s photo when they have one, not just initials."
        ),
        ReleaseNote(
            version: "1.0.0",
            year: 2026,
            month: 9,
            day: 12,
            notes: "Bugs & requests posts and comments now include the app version, phone, and settings so we can debug faster."
        ),
        ReleaseNote(
            version: "1.0.0",
            year: 2026,
            month: 9,
            day: 12,
            notes: "Feed is one list. Plus: write a note, tag people, and pick fights next to photo or video. Everything selects every fight. Each post shows a badge for where it went. Inside a fight, posting goes there without asking."
        ),
        ReleaseNote(
            version: "1.0.0",
            year: 2026,
            month: 9,
            day: 12,
            notes: "Setup now ends with a last screen: go to Settings to submit a feature you want or a bug you see. Those will be fixed rapidly."
        ),
        ReleaseNote(
            version: "1.0.0",
            year: 2026,
            month: 9,
            day: 12,
            notes: "New fights start private. People can still join with the code or invite link; only public fights show on Join."
        ),
        ReleaseNote(
            version: "1.0.0",
            year: 2026,
            month: 9,
            day: 12,
            notes: "Fight detail corners now follow one scaled family: the header, standings, and chart share the outer card radius, with tighter nested corners on inner rows and chart-type chips."
        ),
        ReleaseNote(
            version: "1.0.0",
            year: 2026,
            month: 9,
            day: 12,
            notes: "Opening FitFight shows your last Fights right away. Update checks run in the background; if a new build is ready you’ll get a small popup. Challenge reminders are asked once, not every launch. Offline still shows your last Fights."
        ),
        ReleaseNote(
            version: "1.0.0",
            year: 2026,
            month: 9,
            day: 12,
            notes: "Joining or starting a fight now counts Apple Health Steps from the fight start, not from join time, and uploads them right away."
        ),
        ReleaseNote(
            version: "1.0.0",
            year: 2026,
            month: 9,
            day: 11,
            notes: "You can update Apple Health access under You, so existing accounts can allow extra Health types without deleting the account. Fights still use steps only."
        ),
        ReleaseNote(
            version: "1.0.0",
            year: 2026,
            month: 9,
            day: 11,
            notes: "The required-update screen now fills Night and Day correctly, without leftover bands or a muddy overlay."
        ),
        ReleaseNote(
            version: "1.0.0",
            year: 2026,
            month: 9,
            day: 11,
            notes: "New accounts are asked about challenge reminders during setup, before iPhone’s permission sheet. Lock-screen alerts never include step counts. Versions stays under You → Settings."
        ),
        ReleaseNote(
            version: "1.0.0",
            year: 2026,
            month: 9,
            day: 11,
            notes: "Live fights can send a once-a-day status nudge. Tap it to open the fight and read a short in-app recap."
        ),
        ReleaseNote(
            version: "1.0.0",
            year: 2026,
            month: 9,
            day: 11,
            notes: "FitFight can remind you when a fight ends and when to sync before the 24-hour window closes. Allow notifications only when the server can send them."
        ),
        ReleaseNote(
            version: "1.0.0",
            year: 2026,
            month: 9,
            day: 11,
            notes: "Repeating fights stay on one page. A History tab lists earlier windows with their standings and result. The Fights list shows one row per series. Standings put the leader in a winner band, then everyone else below."
        ),
        ReleaseNote(
            version: "1.0.0",
            year: 2026,
            month: 9,
            day: 11,
            notes: "Bugs & requests now has Report and Hide this person on other people’s posts, the same way Feed does."
        ),
        ReleaseNote(
            version: "1.0.0",
            year: 2026,
            month: 9,
            day: 10,
            notes: "After a fight ends, Finished shows P until everyone syncs or 24 hours pass. Miss the window and you lose. Opening it shows a tentative result, not a win."
        ),
        ReleaseNote(
            version: "1.0.0",
            year: 2026,
            month: 9,
            day: 10,
            notes: "Create and Join on New now use the same icon size."
        ),
        ReleaseNote(
            version: "1.0.0",
            year: 2026,
            month: 9,
            day: 10,
            notes: "On a Bugs & requests post, Marc can tap Send to Cursor to start a cloud agent with the post and comments."
        ),
        ReleaseNote(
            version: "1.0.0",
            year: 2026,
            month: 9,
            day: 10,
            notes: "Join shows a spinner while public fights load. Opening one stays on Join with a Join button, not the live fight and its step refresh."
        ),
        ReleaseNote(
            version: "1.0.0",
            year: 2026,
            month: 9,
            day: 10,
            notes: "Pull to refresh shows the sync steps from Fights, a fight, Feed, and You, not only when you open the app."
        ),
        ReleaseNote(
            version: "1.0.0",
            year: 2026,
            month: 9,
            day: 10,
            notes: "The Fights list shows how much time is left as months, weeks, days, hours, and minutes, without the end date. Under two days you see the days and the hours. Inside a fight, the exact end time is still there."
        ),
        ReleaseNote(
            version: "1.0.0",
            year: 2026,
            month: 9,
            day: 10,
            notes: "Fights are public or private. Anyone can join with the code or link. Only public fights show on Join."
        ),
        ReleaseNote(
            version: "1.0.0",
            year: 2026,
            month: 9,
            day: 10,
            notes: "Apple Health can also sync energy, distance, exercise, stand, flights, and workouts. Fights still use steps only. Other activity stays private on your account."
        ),
        ReleaseNote(
            version: "1.0.0",
            year: 2026,
            month: 9,
            day: 10,
            notes: "Each fight now shows the exact date and time it stops, not only how many days are left."
        ),
        ReleaseNote(
            version: "1.0.0",
            year: 2026,
            month: 9,
            day: 10,
            notes: "Pull to refresh stays open with a spinner and tells you when FitFight is syncing your steps, updating the database, and counting the gap to your friend. Opening the app shows the same."
        ),
        ReleaseNote(
            version: "1.0.0",
            year: 2026,
            month: 9,
            day: 9,
            notes: "Slide to start keeps vibrating until you let go, and the pulses speed up as you drag farther."
        ),
        ReleaseNote(
            version: "1.0.0",
            year: 2026,
            month: 9,
            day: 9,
            notes: "Feed now has swipeable Main and fight tabs. Plus opens one composer where you add a photo, video, or note, tag people, and pick more than one place to post. Posts can get any emoji and nested comments. Inside a fight, Stats and Feed are tabs."
        ),
        ReleaseNote(
            version: "1.0.0",
            year: 2026,
            month: 9,
            day: 9,
            notes: "Every day so far has ten chart styles. Tap a badge to switch between line, histogram, bars, pace, heat, track, oval, rings, stack, and dots."
        ),
        ReleaseNote(
            version: "1.0.0",
            year: 2026,
            month: 9,
            day: 9,
            notes: "An outdated beta only shows an update dialog. You can’t use FitFight until you install the latest version."
        ),
        ReleaseNote(
            version: "1.0.0",
            year: 2026,
            month: 9,
            day: 9,
            notes: "Bugs & requests now lets you post as soon as the title and details each have at least one character."
        ),
        ReleaseNote(
            version: "1.0.0",
            year: 2026,
            month: 9,
            day: 9,
            notes: "Fight standings update as soon as your Steps sync, instead of waiting about 30 seconds."
        ),
        ReleaseNote(
            version: "1.0.0",
            year: 2026,
            month: 9,
            day: 9,
            notes: "A Feed tab collects photos, videos, and notes from every fight you’re in. Tap + to post to a fight. Recurring fights keep their posts when a new round starts. You can add a profile photo when you pick a username. New accounts are asked to connect Apple Health during setup."
        ),
        ReleaseNote(
            version: "1.0.0",
            year: 2026,
            month: 9,
            day: 9,
            notes: "New fights now repeat when they end. You can still turn that off while creating."
        ),
        ReleaseNote(
            version: "1.0.0",
            year: 2026,
            month: 9,
            day: 9,
            notes: "Your profile and username now use the FitFight API, keeping the app compatible as the database evolves."
        ),
        ReleaseNote(
            version: "1.0.0",
            year: 2026,
            month: 9,
            day: 9,
            notes: "Buttons now tap with haptic feedback, and Slide to start ticks harder as you drag the thumb toward the end."
        ),
        ReleaseNote(
            version: "1.0.0",
            year: 2026,
            month: 9,
            day: 7,
            notes: "FitFight now requires the latest available app version. An update screen stays until you install it, with a direct link to TestFlight or the App Store."
        ),
        ReleaseNote(
            version: "1.0.0",
            year: 2026,
            month: 9,
            day: 7,
            notes: "Refer a friend from You or share a fight directly. Links help friends install FitFight through TestFlight, and reopening the link after installation keeps the referral and challenge together."
        ),
        ReleaseNote(
            version: "1.0.0",
            year: 2026,
            month: 9,
            day: 6,
            notes: "On a repeating fight, after the start day you can join this round or wait for the next one. People waiting for the next round show up on the fight without counting in this round’s standings."
        ),
        ReleaseNote(
            version: "1.0.0",
            year: 2026,
            month: 9,
            day: 6,
            notes: "A tap anywhere on a Bugs & requests card opens it, not only the title."
        ),
        ReleaseNote(
            version: "1.0.0",
            year: 2026,
            month: 9,
            day: 5,
            notes: "Bugs & requests now sits on its own on You, above Settings."
        ),
        ReleaseNote(
            version: "1.0.0",
            year: 2026,
            month: 9,
            day: 5,
            notes: "Create and Join on New now use the same gray captions, and they no longer mention codes or inviting people."
        ),
        ReleaseNote(
            version: "1.0.0",
            year: 2026,
            month: 9,
            day: 5,
            notes: "Apple Health sync failures now include an error reference on You and diagnostic details to help investigate."
        ),
        ReleaseNote(
            version: "1.0.0",
            year: 2026,
            month: 9,
            day: 5,
            notes: "Fights refresh with fewer network requests, and private Apple Health timing logs help diagnose slow syncs."
        ),
        ReleaseNote(
            version: "1.0.0",
            year: 2026,
            month: 9,
            day: 5,
            notes: "Apple Health on You shows today’s step count correctly."
        ),
        ReleaseNote(
            version: "1.0.0",
            year: 2026,
            month: 9,
            day: 5,
            notes: "Invitation responses are secured, and unavailable Apple Health data no longer replaces saved Steps with zero."
        ),
        ReleaseNote(
            version: "1.0.0",
            year: 2026,
            month: 9,
            day: 4,
            notes: "Share on a fight uses the same space under the section title as Action and Standings."
        ),
        ReleaseNote(
            version: "1.0.0",
            year: 2026,
            month: 9,
            day: 4,
            notes: "You can name a fight. Title and action are both optional; if you skip a title, the action is the name on Fights."
        ),
        ReleaseNote(
            version: "1.0.0",
            year: 2026,
            month: 9,
            day: 4,
            notes: "You → Settings now has Bugs & requests: post a bug or a feature request, see what other people submitted, upvote, and comment with your username."
        ),
        ReleaseNote(
            version: "1.0.0",
            year: 2026,
            month: 9,
            day: 4,
            notes: "New now starts with Create or Join. Joinable fights use a 4-character code and a live list; share the code or link from the fight. Recurring fights roll into the next window when the current one ends. Leave from the fight if you do not want the next one."
        ),
        ReleaseNote(
            version: "1.0.0",
            year: 2026,
            month: 9,
            day: 4,
            notes: "Every fight in the list is now titled by the action the loser owes, because that is the only name a fight has. The number on the right is how far ahead or behind you are, the days left sit underneath, and every live fight is the same size instead of one large card on top."
        ),
        ReleaseNote(
            version: "1.0.0",
            year: 2026,
            month: 9,
            day: 4,
            notes: "The TestFlight update notice sits under the version line at the top of the screen and uses a solid card instead of a see-through toast over the tab bar."
        ),
        ReleaseNote(
            version: "1.0.0",
            year: 2026,
            month: 9,
            day: 4,
            notes: "FitFight now follows your iPhone language in English or French, including fights, Apple Health access, settings, errors, accessibility labels, and the Versions history."
        ),
        ReleaseNote(
            version: "1.0.0",
            year: 2026,
            month: 9,
            day: 4,
            notes: "Apple Health background sync now starts at launch, preserves interrupted work for the next foreground refresh, and shows private sync status under You. Fight standings show relative freshness and whether ended fights include complete final Steps."
        ),
        ReleaseNote(
            version: "1.0.0",
            year: 2026,
            month: 9,
            day: 3,
            notes: "Fight setup uses a normal Next button on the first steps, then a real slide-to-start control on review so creating a fight cannot be mistaken for a swipe."
        ),
        ReleaseNote(
            version: "1.0.0",
            year: 2026,
            month: 9,
            day: 3,
            notes: "Tapping Fights again while a fight is open returns you to the list. You can also swipe from the left edge to go back, like in other iOS apps."
        ),
        ReleaseNote(
            version: "1.0.0",
            year: 2026,
            month: 9,
            day: 3,
            notes: "Fight setup now shows New fight beside the first-step progress, then replaces it with Back as you move through the remaining steps."
        ),
        ReleaseNote(
            version: "1.0.0",
            year: 2026,
            month: 9,
            day: 3,
            notes: "Fight setup now opens directly on the current step, without a repeated New Fight heading above the progress and Back controls."
        ),
        ReleaseNote(
            version: "1.0.0",
            year: 2026,
            month: 9,
            day: 3,
            notes: "Fight setup now starts with the Steps metric, then duration, opponents, loser action, and review. Next stays at the bottom on short steps, and Return closes every setup keyboard."
        ),
        ReleaseNote(
            version: "1.0.0",
            year: 2026,
            month: 9,
            day: 3,
            notes: "Creating a Fight is now a clear four-step flow: enter opponents with Return, choose the duration, agree on the loser action, then review every detail before starting."
        ),
        ReleaseNote(
            version: "1.0.0",
            year: 2026,
            month: 9,
            day: 3,
            notes: "Opening the app now shows an in-app notice when a newer TestFlight build is available, so you can open TestFlight and tap Update."
        ),
        ReleaseNote(
            version: "1.0.0",
            year: 2026,
            month: 9,
            day: 3,
            notes: "Inside a fight, the Total and Today tiles under the main card are gone. The head-to-head card, action, standings, and daily breakdown stay."
        ),
        ReleaseNote(
            version: "1.0.0",
            year: 2026,
            month: 9,
            day: 3,
            notes: "Standings now show each person's last Apple Health sync date and time, so you can see whether a score is current or someone has not uploaded yet."
        ),
        ReleaseNote(
            version: "1.0.0",
            year: 2026,
            month: 9,
            day: 2,
            notes: "FitFight now focuses on private Steps challenges: invite people by exact username, choose a duration, agree on the action, and compare Apple Health Steps. Privacy, Support, Versions, and permanent account deletion are available under You."
        ),
        ReleaseNote(
            version: "0.9.0",
            year: 2026,
            month: 9,
            day: 1,
            notes: "Fights and standings now identify people by their usernames, and head-to-head comparisons show the actual step difference instead of a generic position label."
        ),
        ReleaseNote(
            version: "0.9.0",
            year: 2026,
            month: 9,
            day: 1,
            notes: "Offline refreshes keep your profile available, cleanup from a previous account no longer interrupts Apple Health for the current account, and 1-day fights show the correct time remaining."
        ),
        ReleaseNote(
            version: "0.9.0",
            year: 2026,
            month: 9,
            day: 1,
            notes: "Fights appear immediately from the last successful update, refresh automatically when FitFight becomes active, and can be refreshed by pulling down on the Fights list or inside a Fight. A failed refresh keeps the existing Fights visible."
        ),
        ReleaseNote(
            version: "0.9.0",
            year: 2026,
            month: 8,
            day: 31,
            notes: "New fight now includes 1-hour, 6-hour, and 1-day durations for quickly testing a complete Fight, alongside the existing longer options."
        ),
        ReleaseNote(
            version: "0.9.0",
            year: 2026,
            month: 8,
            day: 31,
            notes: "Fight invitations now appear at the top of Fights, before active challenges, so requests waiting for a response are immediately visible."
        ),
        ReleaseNote(
            version: "0.9.0",
            year: 2026,
            month: 8,
            day: 31,
            notes: "Delete account now permanently removes your profile, username, uploaded Steps, invitations, memberships, scores, and fights you created, then clears local Health sync data and signs you out. FitFight also disconnects Sign in with Apple automatically when Apple supplied a revocable credential. Privacy and Support now explain the same behavior and the daily Steps shared inside a fight."
        ),
        ReleaseNote(
            version: "0.9.0",
            year: 2026,
            month: 8,
            day: 30,
            notes: "FitFight is now only private Steps challenges: three tabs (Fights, New, You), exact usernames instead of friendships, a required loser action, and 3-day, 1-week, 2-week, or 1-month durations. Requests, money, other metrics, and dead settings are gone; Privacy and Support links are added."
        ),
        ReleaseNote(
            version: "0.9.0",
            year: 2026,
            month: 8,
            day: 30,
            notes: "FitFight now sends only Apple's merged Steps totals: one exact total for each Fight window and the relevant daily totals for charts. Raw samples, deletions, source and device details, and Apple Health archives are no longer collected."
        ),
        ReleaseNote(
            version: "0.9.0",
            year: 2026,
            month: 8,
            day: 30,
            notes: "Apple Health synchronization now replaces an incompatible upload left by an older build while preserving the prepared HealthKit archive. Compatible interrupted uploads still resume normally."
        ),
        ReleaseNote(
            version: "0.9.0",
            year: 2026,
            month: 8,
            day: 30,
            notes: "Apple Health archives now reach private Storage with the complete signed resumable-upload authorization required by Supabase. Initial synchronization can continue instead of failing immediately after the server authorizes it."
        ),
        ReleaseNote(
            version: "0.9.0",
            year: 2026,
            month: 8,
            day: 30,
            notes: "Large Apple Health histories can now complete their first sync instead of stopping at 50 MiB. FitFight still uploads one resumable private archive and advances the HealthKit checkpoint only after the server processes it and removes the object."
        ),
        ReleaseNote(
            version: "0.9.0",
            year: 2026,
            month: 8,
            day: 30,
            notes: "Apple Health sync now accepts active Fight windows correctly, explains whether a failure happened while preparing, uploading, or processing Steps, and enables best-effort background updates when iOS permits. Manual sync still works whenever FitFight is open."
        ),
        ReleaseNote(
            version: "0.9.0",
            year: 2026,
            month: 8,
            day: 30,
            notes: "Apple Health sync can now resume an interrupted upload without starting over. FitFight advances its HealthKit checkpoint only after the complete archive is safely processed, freezes finished days, and uses the exact Fight end time so later Steps cannot change the result."
        ),
        ReleaseNote(
            version: "0.9.0",
            year: 2026,
            month: 8,
            day: 29,
            notes: "Steps fights still use Apple's merged total, so overlapping Apple Watch, iPhone, WHOOP, Garmin, and other sources are not added together. FitFight now sends every accessible raw Steps sample, deletion, source statistic, device detail, and metadata value through its secure backend for diagnostics and future features."
        ),
        ReleaseNote(
            version: "0.9.0",
            year: 2026,
            month: 8,
            day: 29,
            notes: "Selected rows now have properly concentric corners, and dividers disappear cleanly around the selection. Requests no longer drifts sideways when you scroll."
        ),
        ReleaseNote(
            version: "0.9.0",
            year: 2026,
            month: 8,
            day: 29,
            notes: "New look, built from the approved design kit. One palette instead of ten accent colours: moss is you and winning, ember is losing and urgent, gold is progress. Nunito replaces Manrope. Every screen rebuilt: a moss hero card on Fights, a head-to-head block and leaderboard on a fight, new form controls on New fight. Look is now Night or Day. You → Settings → Design system shows every token and component in the app."
        ),
        ReleaseNote(
            version: "0.9.0",
            year: 2026,
            month: 8,
            day: 27,
            notes: "Staging talks to the new persistent develop database. Sign in again on this build (the old staging host is gone)."
        ),
        ReleaseNote(
            version: "0.9.0",
            year: 2026,
            month: 8,
            day: 26,
            notes: "Start fight shows Starting… and ignores extra taps so one tap cannot create duplicate fights."
        ),
        ReleaseNote(
            version: "0.9.0",
            year: 2026,
            month: 8,
            day: 25,
            notes: "Pick a username after sign-in. Start a Steps fight from the phone (no extra server). Apple Health uploads. Standings come from the database. Add friends on You with their username. Design tab is gone. Version line shows version and build number."
        ),
        ReleaseNote(
            version: "0.9.0",
            year: 2026,
            month: 8,
            day: 25,
            notes: "If you are not signed in you get a welcome screen (FitFight, a line of copy, Sign in with Apple). The tabs stay hidden until you are in."
        ),
        ReleaseNote(
            version: "0.9.0",
            year: 2026,
            month: 8,
            day: 25,
            notes: "This TestFlight talks to develop. The version at the top includes staging and the date of the last ship. Still 0.9.0. Only the build number and the date change."
        ),
        ReleaseNote(
            version: "0.8.0",
            year: 2026,
            month: 8,
            day: 25,
            notes: "The version at the top now says prod or staging, so you can see which Supabase the phone is talking to."
        ),
        ReleaseNote(
            version: "0.8.0",
            year: 2026,
            month: 8,
            day: 25,
            notes: "Sign in, add friends by handle, start a real Steps fight, Apple Health uploads to the server, standings come from the database. Fights are no longer the fixture people. When the days are up the fight closes on the server. You do not have to leave the app open. Design tab still previews the old mock. Requests is unchanged."
        ),
        ReleaseNote(
            version: "0.8.0",
            year: 2026,
            month: 8,
            day: 24,
            notes: "You can sign in with Apple. You shows your real handle. You → Data sources reads today’s Steps from Apple Health (the HealthKit total, not every source added together) and lists contributing apps when HealthKit names them. Empty reads say “No accessible data”. You → Settings has Delete account."
        ),
        ReleaseNote(
            version: "0.7.0",
            year: 2026,
            month: 8,
            day: 23,
            notes: "Requests has a Talk to the boss button. It opens a private chat with Marc, not the public vote board. What you send is emailed to him; he writes back from his inbox until the app has a server."
        ),
        ReleaseNote(
            version: "0.6.0",
            year: 2026,
            month: 8,
            day: 23,
            notes: "Ten new looks for the app, plus a Design tab to flip between them. Each one is a real redesign of the fights screen with its own colours and its own idea of what matters: Ring closes an activity ring for every fight, Ledger reads like a betting statement, Arena puts you face to face with whoever is beating you, Soft says it in a sentence, Terminal prints it as monospace, Stack floats it on frosted glass, Podium builds a gold podium, Pulse turns the pot into one stacked bar, Bento lays it out as uneven tiles and Zine sets it like a printed page. Every design shows the same fights and the same money. Only the look changes. The tab shows all eleven side by side, live, and one tap swaps the app over."
        ),
        ReleaseNote(
            version: "0.5.1",
            year: 2026,
            month: 8,
            day: 23,
            notes: "Everything was too round. Measuring the corners against the mockups showed the request cards curving over 12 points where the design curves over 6, and the Top/Features/Bugs switcher, the vote pill, the Feature/Bug tags and the day and stake chips were all close to twice as round as they should be. Section titles also sit slightly inside the card below them, the way the design draws them."
        ),
        ReleaseNote(
            version: "0.5.0",
            year: 2026,
            month: 8,
            day: 23,
            notes: "The app was shouting. Measuring the brightness of every line against the mockups showed that most quiet text (the eyebrows over card titles, the line under each screen title, stat labels, handles, timestamps, +2 more) was rendering at 62% white where the design uses 40%. The bell, the Edit pill and the fight nav buttons also had a grey fill the design does not have, and the bell itself was three points too big. Buttons are the mockups' size now, and a part-filled progress bar is no longer two translucent whites stacked up."
        ),
        ReleaseNote(
            version: "0.4.2",
            year: 2026,
            month: 8,
            day: 23,
            notes: "Another measuring pass over the mockups. The Top/Features/Bugs switcher was seven points too tall, a fight card with people still to accept grew taller than one without, and the kickers above every card title sat two points high. All fixed."
        ),
        ReleaseNote(
            version: "0.4.1",
            year: 2026,
            month: 8,
            day: 23,
            notes: "Everyone has their face back: Leo, Sam, Nina, Theo, Ivy and you now use the photographs from the design instead of coloured initials. Settings rows, the pending pill and the option rows on New fight are the sizes the mockups use."
        ),
        ReleaseNote(
            version: "0.4.0",
            year: 2026,
            month: 8,
            day: 23,
            notes: "The app now uses Manrope, the typeface the design was drawn in, instead of the system font. Every title, name and number is the shape it is in the mockups."
        ),
        ReleaseNote(
            version: "0.3.1",
            year: 2026,
            month: 8,
            day: 23,
            notes: "Rebuilt every screen against pixel measurements of the design screenshots: inline standings bars, tinted card footers, the rank ring on a fight, and the real spacing everywhere."
        ),
        ReleaseNote(
            version: "0.3.0",
            year: 2026,
            month: 8,
            day: 22,
            notes: "The approved look, as a real iOS app. Four tabs matching the screenshots: Fights, New, Requests, You. Dark/light plus ten accents."
        ),
        ReleaseNote(
            version: "0.2.0",
            year: 2026,
            month: 8,
            day: 22,
            notes: "Placeholder themes (Arena, Pulse, Locker, Rogue). Superseded."
        ),
        ReleaseNote(
            version: "0.1.0",
            year: 2026,
            month: 8,
            day: 22,
            notes: "First TestFlight. App name on screen, version at the top, and a Versions list for every release."
        ),
    ]

    /// Array is newest-first; same-day rows keep that order. Sorted once: You and
    /// Versions read these on every render.
    static let newestFirst: [ReleaseNote] = releases.enumerated().sorted { lhs, rhs in
        if lhs.element.date != rhs.element.date {
            return lhs.element.date > rhs.element.date
        }
        return lhs.offset < rhs.offset
    }.map(\.element)

    /// TestFlight keeps the full build history. Production starts at 1.0.
    static let visible: [ReleaseNote] = AppVersion.backend == "prod"
        ? newestFirst.filter { !$0.version.hasPrefix("0.") }
        : newestFirst

    static let current: ReleaseNote? = newestFirst.first { $0.version == AppVersion.marketing }
}
