# frozen_string_literal: true

gem "minitest", "~> 5.0"
require "minitest/autorun"
require "minitest/mock"
require "ostruct"
require "tmpdir"
require "yaml"

# Exercise the real lane without signing, uploading, or contacting Apple.
$LOADED_FEATURES << "spaceship.rb"
module Spaceship
    module ConnectAPI
        class App
            def self.find(_identifier); end
        end

        class Build
            def self.all(**_options); end
        end

    end
end

class ReleaseAvailabilityTest < Minitest::Test
    AppleApp = Struct.new(:groups, :live, :candidate) do
        def id = "1234"
        def get_beta_groups = groups
        def get_app_store_versions(filter:, includes:)
            return [candidate, live].compact if filter == { platform: "IOS" } && includes == "build"

            raise "Only installable App Store builds may become mandatory" unless filter == {
                platform: "IOS", appVersionState: "READY_FOR_DISTRIBUTION"
            } && includes == "build"
            live ? [live] : []
        end
    end

    def setup
        @lane = TestFlightLane.new
        @older = OpenStruct.new(
            id: "old", version: "153", app_version: "1.0.0", processing_state: "VALID", expired: false,
            build_beta_detail: OpenStruct.new(external_build_state: "IN_BETA_TESTING")
        )
        @newer = OpenStruct.new(
            id: "new", version: "160", app_version: "1.0.0", processing_state: "VALID", expired: false,
            build_beta_detail: OpenStruct.new(external_build_state: "WAITING_FOR_BETA_REVIEW")
        )
        @group = OpenStruct.new(is_internal_group: false, fetch_builds: [@older, @newer])
        @app = AppleApp.new([@group], nil, nil)
        @registered = [{ "channel" => "staging", "version" => "1.0.0", "build" => 160 }]
        @previous = {}
    end

    def manifest
        Spaceship::ConnectAPI::Build.stub(:all, [@older, @newer]) do
            @lane.available_app_releases(@app, @registered, @previous)
        end
    end

    def test_pending_review_does_not_replace_the_available_build_or_enable_enforcement
        policy = manifest.fetch("staging")
        assert_equal 153, policy.fetch("latest").fetch("build")
        assert_equal false, policy.fetch("enforced")
        assert_equal 160, policy.fetch("review").fetch("build")
        assert_equal 160, policy.fetch("internal").fetch("build")
    end

    def test_approval_and_group_availability_automatically_require_the_new_build
        @newer.build_beta_detail.external_build_state = "IN_BETA_TESTING"
        policy = manifest.fetch("staging")
        assert_equal 160, policy.fetch("latest").fetch("build")
        assert_nil policy.fetch("review")
        assert_nil policy.fetch("internal")
        assert_equal true, policy.fetch("enforced")
    end

    def test_only_the_public_build_can_start_source_scoring
        @registered.first["source_steps"] = true
        assert_nil manifest.dig("staging", "latest", "source_steps")
        @newer.build_beta_detail.external_build_state = "IN_BETA_TESTING"
        assert_equal true, manifest.dig("staging", "latest", "source_steps")
        @app.live = OpenStruct.new(version_string: "1.0", build: @newer)
        assert_nil manifest.dig("prod", "latest", "source_steps")
        @registered << @registered.first.merge("channel" => "prod")
        assert_equal true, manifest.dig("prod", "latest", "source_steps")
    end

    def test_a_build_missing_from_an_external_group_is_not_yet_mandatory
        @newer.build_beta_detail.external_build_state = "IN_BETA_TESTING"
        @app.groups << OpenStruct.new(is_internal_group: false, fetch_builds: [@older])
        policy = manifest.fetch("staging")
        assert_equal 153, policy.fetch("latest").fetch("build")
        assert_equal 160, policy.fetch("internal").fetch("build")
        assert_equal 160, policy.fetch("review").fetch("build")
    end

    def test_beta_review_is_admitted_but_unsubmitted_and_unregistered_builds_are_not
        @newer.build_beta_detail.external_build_state = "IN_BETA_REVIEW"
        assert_equal 160, manifest.dig("staging", "review", "build")
        @newer.build_beta_detail.external_build_state = "READY_FOR_BETA_SUBMISSION"
        policy = manifest.fetch("staging")
        assert_equal 153, policy.fetch("latest").fetch("build")
        assert_equal 160, policy.fetch("review").fetch("build")
        assert_equal 160, policy.fetch("internal").fetch("build")
        @newer.build_beta_detail.external_build_state = "IN_BETA_REVIEW"
        @registered.clear
        assert_nil manifest.dig("staging", "review")
        assert_nil manifest.dig("staging", "internal")
    end

    def test_internal_groups_do_not_hold_back_an_external_release
        @newer.build_beta_detail.external_build_state = "IN_BETA_TESTING"
        @app.groups << OpenStruct.new(is_internal_group: true, fetch_builds: [])
        assert_equal 160, manifest.dig("staging", "latest", "build")
        assert_nil manifest.dig("staging", "internal")
    end

    def test_internal_only_latest_is_offered_without_making_friends_update
        @newer.build_beta_detail.external_build_state = "READY_FOR_BETA_SUBMISSION"
        mid = OpenStruct.new(
            id: "mid", version: "155", app_version: "1.0.0", processing_state: "VALID", expired: false,
            build_beta_detail: OpenStruct.new(external_build_state: "READY_FOR_BETA_SUBMISSION")
        )
        @registered = [
            { "channel" => "staging", "version" => "1.0.0", "build" => 153 },
            { "channel" => "staging", "version" => "1.0.0", "build" => 155 },
            { "channel" => "staging", "version" => "1.0.0", "build" => 160 }
        ]
        @previous = { "staging" => { "enforced" => true } }
        Spaceship::ConnectAPI::Build.stub(:all, [@older, mid, @newer]) do
            policy = @lane.available_app_releases(@app, @registered, @previous).fetch("staging")
            assert_equal 153, policy.fetch("latest").fetch("build")
            assert_equal 160, policy.fetch("internal").fetch("build")
            assert_equal 160, policy.fetch("review").fetch("build")
            assert_equal true, policy.fetch("enforced")
        end
    end

    def test_expired_or_unprocessed_builds_do_not_become_mandatory
        @newer.build_beta_detail.external_build_state = "IN_BETA_TESTING"
        @newer.expired = true
        assert_equal 153, manifest.dig("staging", "latest", "build")
        @newer.expired = false
        @newer.processing_state = "PROCESSING"
        assert_equal 153, manifest.dig("staging", "latest", "build")
    end

    def test_a_build_without_beta_detail_is_skipped
        @newer.build_beta_detail.external_build_state = "IN_BETA_TESTING"
        released = OpenStruct.new(
            id: "store", version: "170", app_version: "1.0.0", processing_state: "VALID", expired: false,
            build_beta_detail: nil
        )
        @group.fetch_builds << released
        policy = Spaceship::ConnectAPI::Build.stub(:all, [@older, @newer, released]) do
            @lane.available_app_releases(@app, @registered, @previous)
        end.fetch("staging")
        assert_equal 160, policy.fetch("latest").fetch("build")
        assert_nil policy.fetch("review")
    end

    def test_same_day_app_store_versions_use_version_order_for_review
        @app.live = OpenStruct.new(version_string: "1.9.0", created_date: "2026-12-13T07:50:30-08:00", build: OpenStruct.new(version: "240"))
        @app.candidate = OpenStruct.new(version_string: "1.10.0", created_date: "2026-12-13T23:32:34-08:00", build: OpenStruct.new(version: "242"))
        @registered << { "channel" => "prod", "version" => "1.10.0", "build" => 242 }
        policy = manifest.fetch("prod")
        assert_equal 240, policy.dig("latest", "build")
        assert_equal 242, policy.dig("review", "build")
    end

    def test_production_review_does_not_replace_the_public_release
        @app.live = OpenStruct.new(version_string: "1.0.0", build: OpenStruct.new(version: "140"))
        @app.candidate = OpenStruct.new(version_string: "1.1.0", build: OpenStruct.new(version: "170"))
        @registered << { "channel" => "prod", "version" => "1.1.0", "build" => 170 }
        policy = manifest.fetch("prod")
        assert_equal 140, policy.fetch("latest").fetch("build")
        assert_equal 170, policy.fetch("review").fetch("build")
        assert_nil policy.fetch("internal")
        assert_equal false, policy.fetch("enforced")
        @app.live = @app.candidate
        policy = manifest.fetch("prod")
        assert_equal 170, policy.fetch("latest").fetch("build")
        assert_nil policy.fetch("review")
        assert_equal true, policy.fetch("enforced")
    end

    def test_two_part_app_store_version_is_written_as_marketing_version
        @app.live = OpenStruct.new(version_string: "1.0", build: OpenStruct.new(version: "113"))
        policy = manifest.fetch("prod")
        assert_equal "1.0.0", policy.fetch("latest").fetch("version")
        assert_equal 113, policy.fetch("latest").fetch("build")
        assert_equal false, policy.fetch("enforced")
    end

    def test_two_part_apple_testflight_version_matches_registered_marketing_version
        @older.app_version = "1.0.0"
        @older.version = "190"
        @newer.app_version = "1.1"
        @newer.version = "200"
        @registered = [{ "channel" => "staging", "version" => "1.1.0", "build" => 200 }]
        policy = manifest.fetch("staging")
        assert_equal 190, policy.fetch("latest").fetch("build")
        assert_equal "1.1.0", policy.fetch("internal").fetch("version")
        assert_equal 200, policy.fetch("internal").fetch("build")
        assert_equal 200, policy.fetch("review").fetch("build")
    end

    def test_promoting_internal_keeps_the_previous_tester_build_admitted
        @previous = {
            "staging" => {
                "latest" => { "version" => "1.0.0", "build" => 153, "update_url" => "itms-beta://" },
                "review" => { "version" => "1.0.0", "build" => 155, "update_url" => "itms-beta://" },
                "internal" => { "version" => "1.0.0", "build" => 155, "update_url" => "itms-beta://" },
                "enforced" => true
            }
        }
        @registered = [
            { "channel" => "staging", "version" => "1.0.0", "build" => 153 },
            { "channel" => "staging", "version" => "1.0.0", "build" => 155 },
            { "channel" => "staging", "version" => "1.0.0", "build" => 160 }
        ]
        @newer.build_beta_detail.external_build_state = "READY_FOR_BETA_SUBMISSION"
        policy = manifest.fetch("staging")
        assert_equal 153, policy.fetch("latest").fetch("build")
        assert_equal 155, policy.fetch("review").fetch("build")
        assert_equal 160, policy.fetch("internal").fetch("build")
        assert_equal true, policy.fetch("enforced")
    end

    def test_a_missed_internal_match_keeps_the_previous_tester_build
        @previous = {
            "staging" => {
                "latest" => { "version" => "1.0.0", "build" => 153, "update_url" => "itms-beta://" },
                "review" => { "version" => "1.1.0", "build" => 200, "update_url" => "itms-beta://" },
                "internal" => { "version" => "1.1.0", "build" => 200, "update_url" => "itms-beta://" },
                "enforced" => true
            }
        }
        @registered = [
            { "channel" => "staging", "version" => "1.0.0", "build" => 153 },
            { "channel" => "staging", "version" => "1.1.0", "build" => 200 }
        ]
        policy = manifest.fetch("staging")
        assert_equal 153, policy.fetch("latest").fetch("build")
        assert_equal 200, policy.fetch("review").fetch("build")
        assert_equal 200, policy.fetch("internal").fetch("build")
        assert_equal "1.1.0", policy.fetch("internal").fetch("version")
    end

    def test_first_app_store_review_can_run_before_a_public_release_exists
        @app.candidate = OpenStruct.new(version_string: "1.0.0", build: OpenStruct.new(version: "170"))
        @registered << { "channel" => "prod", "version" => "1.0.0", "build" => 170 }
        assert_nil manifest.dig("prod", "latest")
        assert_equal 170, manifest.dig("prod", "review", "build")
        assert_nil manifest.dig("prod", "internal")
    end

    def test_enforcement_cannot_be_disabled_by_a_release_built_without_the_gate
        @previous = { "staging" => { "enforced" => true } }
        assert_raises(RuntimeError) { manifest }
    end
end

module UI
    def self.message(_text); end
    def self.success(_text); end
    def self.important(_text); end
    def self.user_error!(text) = raise(text)
end

module Actions
    def self.lane_context = { ipa: "test.ipa" }
end

module SharedValues
    IPA_OUTPUT_PATH = :ipa
end

class TestFlightLane
    attr_reader :uploads, :pointers
    attr_accessor :distribution_error

    def initialize
        @lanes = {}
        @uploads = []
        @pointers = []
        instance_eval(File.read(File.join(__dir__, "Fastfile")), "Fastfile")
    end

    def default_platform(_name); end
    def platform(_name) = yield
    def desc(_text); end
    def lane(name, &block) = @lanes[name] = block
    def is_ci = false
    def app_store_connect_api_key(**_options) = { key_id: "test-key" }
    def latest_testflight_build_number(**_options) = 153
    def get_version_number(**_options) = "1.0.0"
    def build_app(**_options); end

    def upload_to_testflight(**options)
        @uploads << options
        raise distribution_error if distribution_error && options[:distribute_external]
    end

    def run_beta
        stub(:write_api_key_file, nil) do
            stub(:revoke_stale_certificates, nil) do
                stub(:verify_healthkit_background_delivery, nil) do
                    stub(:record_uploaded_release, ->(*args) { @pointers << args }) do
                        ENV.stub(:fetch, "test") { @lanes.fetch(:beta).call }
                    end
                end
            end
        end
    end
end

class TestFlightTest < Minitest::Test
    def setup
        @lane = TestFlightLane.new
        @groups = [
            OpenStruct.new(id: "internal", name: "Tester", is_internal_group: true),
            OpenStruct.new(id: "external", name: "External Testers", is_internal_group: false),
            OpenStruct.new(id: "friends", name: "Friends Beta", is_internal_group: false)
        ]
        @app = OpenStruct.new(id: "app", get_beta_groups: @groups)
        @versions = versions = []
        @app.define_singleton_method(:get_app_store_versions) { |filter:| versions if filter == { platform: "IOS" } }
        @build = OpenStruct.new(
            processing_state: "VALID", expired: false,
            build_beta_detail: OpenStruct.new(external_build_state: "WAITING_FOR_BETA_REVIEW")
        )
    end

    def with_apple
        Spaceship::ConnectAPI::App.stub(:find, @app) do
            Spaceship::ConnectAPI::Build.stub(:all, [@build]) { yield }
        end
    end

    def test_upload_waits_for_processing_and_stays_internal
        with_apple { @lane.run_beta }
        assert_equal 1, @lane.uploads.length
        upload = @lane.uploads.first
        assert_equal false, upload[:skip_waiting_for_build_processing]
        assert_equal true, upload[:skip_submission]
        assert_equal false, upload[:distribute_external]
        assert_equal false, upload[:notify_external_testers]
        refute upload.key?(:groups)
        refute_equal true, upload[:distribute_only]
        refute_equal true, upload[:submit_beta_review]
        assert_equal [["staging", "1.0.0", 154]], @lane.pointers
    end

    def test_external_groups_are_not_submitted_or_notified
        @lane.distribution_error = "Apple rejected the beta submission"
        with_apple { @lane.run_beta }
        assert_nil @lane.uploads.find { |options| options[:distribute_external] }
        assert_equal [["staging", "1.0.0", 154]], @lane.pointers
    end

    def test_missing_external_group_does_not_fail_upload
        @groups.reject! { |group| !group.is_internal_group }
        with_apple { @lane.run_beta }
        assert_equal 1, @lane.uploads.length
        assert_equal [["staging", "1.0.0", 154]], @lane.pointers
    end

    def test_release_version_mismatch_fails_before_upload
        ENV["FITFIGHT_RELEASE_VERSION"] = "1.1.0"
        error = assert_raises(RuntimeError) { with_apple { @lane.run_beta } }
        assert_match(/does not match release version 1.1.0/, error.message)
        assert_empty @lane.uploads
    ensure
        ENV.delete("FITFIGHT_RELEASE_VERSION")
    end

    def test_a_version_apple_closed_fails_before_the_archive
        @versions << OpenStruct.new(version_string: "1.0", app_version_state: "READY_FOR_DISTRIBUTION")
        error = assert_raises(RuntimeError) do
            @lane.stub(:build_app, ->(**) { flunk "The archive must not start" }) { with_apple { @lane.run_beta } }
        end
        assert_match(/Apple closed version 1.0.0/, error.message)
    end

    def test_a_version_in_review_and_an_older_closed_version_still_upload
        @versions << OpenStruct.new(version_string: "1.0.0", app_version_state: "WAITING_FOR_REVIEW")
        @versions << OpenStruct.new(version_string: "0.9.0", app_version_state: "REPLACED_WITH_NEW_VERSION")
        with_apple { @lane.run_beta }
        assert_equal 1, @lane.uploads.length
    end
end

class ReleaseGateTest < Minitest::Test
    IPHONE_TESTS = "./.github/workflows/ios-tests.yml"

    def jobs(workflow)
        YAML.safe_load_file(File.join(__dir__, "../.github/workflows", workflow)).fetch("jobs")
    end

    def assert_upload_waits_for_iphone_tests(workflow, upload)
        release = YAML.safe_load_file(File.join(__dir__, "../.github/workflows", workflow))
        assert_equal 'ios-release-${{ github.ref }}', release.dig("concurrency", "group")
        assert_equal false, release.dig("concurrency", "cancel-in-progress")
        all = release.fetch("jobs")
        assert_equal "ios-distribution", all.dig(upload, "concurrency", "group")
        needs = Array(all.fetch(upload)["needs"])
        assert needs.any? { |name| all.dig(name, "uses") == IPHONE_TESTS }, "#{workflow} #{upload} must need the iPhone tests"
        # Each of these lets a job start after a job it needs failed.
        refute_match(/always\(\)|failure\(\)|cancelled\(\)/, all.fetch(upload)["if"].to_s)
    end

    def test_testflight_upload_waits_for_iphone_tests
        assert_upload_waits_for_iphone_tests("ios-testflight.yml", "beta")
    end

    def test_app_store_upload_waits_for_iphone_tests
        assert_upload_waits_for_iphone_tests("ios-app-store.yml", "candidate")
    end

    def test_simulator_workflow_runs_the_same_iphone_tests
        assert jobs("ios-build.yml").values.any? { |job| job["uses"] == IPHONE_TESTS }
        steps = jobs("ios-tests.yml").fetch("tests").fetch("steps")
        assert steps.any? { |step| step["run"] == "scripts/check.sh static ios" }
        assert steps.none? { |step| step["continue-on-error"] }
    end

    # The branch rules wait for these four names. A path filter or a new name leaves a pull request waiting forever.
    def test_required_checks_run_on_every_pull_request
        {
            "Design tokens" => "ios-build.yml", "iPhone checks" => "ios-build.yml",
            "Migrations and RLS" => "database.yml", "Typecheck and tests" => "web.yml"
        }.each do |name, file|
            workflow = YAML.safe_load_file(File.join(__dir__, "../.github/workflows", file))
            # YAML reads the key "on" as true.
            assert_nil workflow.fetch(true).fetch("pull_request"), "#{file} must run on every pull request"
            job = workflow.fetch("jobs").values.find { |candidate| candidate["name"] == name }
            refute_nil job, "#{file} has no job with the name #{name}"
            # GitHub counts a skipped job as passed, and skips a job when one that it needs fails.
            assert_equal job.key?("needs"), job["if"] == "always()", "#{name} must never be skipped"
            assert_includes [nil, "always()"], job["if"], "#{name} must never be skipped"
        end
    end

    def test_iphone_checks_pass_only_after_both_mac_jobs_or_without_app_files
        step = jobs("ios-build.yml").fetch("iphone").fetch("steps").first
        # GitHub reports abandoned for a job that never got a Mac, although its page says cancelled.
        results = %w[success failure cancelled skipped abandoned]
        states = ["true", "false", ""].product(results, results).map do |changed, tests, build|
            values = {
                "needs.design-previews.outputs.app_changed" => changed, "needs.tests.result" => tests, "needs.build.result" => build
            }
            step.fetch("env").fetch("STATE").gsub(/\$\{\{ (.+?) \}\}/) { values.fetch($1) }
        end
        shell = 'for STATE; do export STATE; (eval "$STEP") > /dev/null && echo "$STATE"; done'
        passing = IO.popen({ "STEP" => step.fetch("run") }, ["bash", "-c", shell, "bash", *states], &:read)
        assert_equal "true success success\nfalse skipped skipped\n", passing
    end

    def test_mac_jobs_skip_only_a_pull_request_without_app_files
        all = jobs("ios-build.yml")
        %w[tests build].each { |id| assert_equal "needs.design-previews.outputs.app_changed == 'true'", all.fetch(id)["if"] }
        script = all.fetch("design-previews").fetch("steps").find { |step| step["id"] == "app" }.fetch("run")
        Dir.mktmpdir do |repo|
            git = lambda do |*args|
                identity = %w[-c user.name=Test -c user.email=test@example.com]
                assert system("git", *identity, *args, chdir: repo, out: File::NULL, err: File::NULL), args.join(" ")
            end
            commit = lambda do |file|
                FileUtils.mkdir_p(File.dirname(File.join(repo, file)))
                File.write(File.join(repo, file), "changed\n", mode: "a")
                git.("add", ".")
                git.("commit", "-m", file)
            end
            changed = lambda do |event|
                output = File.join(repo, ".git/output")
                File.write(output, "")
                env = { "GITHUB_EVENT_NAME" => event, "GITHUB_OUTPUT" => output, "RUBYOPT" => nil }
                assert system(env, "bash", "-ec", script, chdir: repo, err: File::NULL)
                File.read(output).strip
            end
            git.("init", "-b", "develop")
            FileUtils.mkdir_p(File.join(repo, ".github/workflows"))
            FileUtils.cp(File.join(__dir__, "../.github/workflows/ios-build.yml"), File.join(repo, ".github/workflows"))
            commit.("FitFight/App.swift")
            assert_equal "changed=true", changed.("pull_request"), "A git error must start the Mac jobs"
            git.("branch", "start")
            commit.("FitFight/App.swift") # develop moves on, which is not a change of the pull request.
            { "web/app/page.tsx" => false, "FitFight/New/Screen.swift" => true, "web/lib/google/google-clients.ts" => true }.each do |file, expected|
                git.("checkout", "-B", "pull-request", "start")
                commit.(file)
                git.("checkout", "-B", "test-merge", "develop")
                git.("merge", "--no-ff", "pull-request")
                assert_equal "changed=#{expected}", changed.("pull_request"), file
            end
            assert_equal "changed=true", changed.("push"), "A push already passed the path filter"
        end
    end
end
