import assert from "node:assert/strict";
import test from "node:test";
import { GlobalRegistrator } from "@happy-dom/global-registrator";

const people = {
    alice: "a0000000-0000-4000-8000-00000000000a",
    bob: "a0000000-0000-4000-8000-00000000000b",
    carol: "a0000000-0000-4000-8000-00000000000c",
};

const base64 = (value: unknown) =>
    Buffer.from(JSON.stringify(value)).toString("base64url");

test("A new account in the same tab never sees the last person's profile", async (t) => {
    // The shell reads the Supabase URL and the browser when its modules load, so both come first. The Apple and
    // Google scripts count as loaded without running.
    process.env.NEXT_PUBLIC_SUPABASE_URL = "http://127.0.0.1:54321";
    GlobalRegistrator.register({
        url: "http://127.0.0.1:3000/app",
        settings: {
            disableJavaScriptFileLoading: true,
            handleDisabledFileLoadingAsSuccess: true,
        },
    });
    // tsx compiles JSX the classic way (tsconfig leaves JSX to Next), so React must be global.
    const React = await import("react");
    Object.assign(globalThis, { React, IS_REACT_ACT_ENVIRONMENT: true });
    const { act } = React;
    const { createRoot } = await import("react-dom/client");
    const { PathnameContext } =
        await import("next/dist/shared/lib/hooks-client-context.shared-runtime");
    const { TooltipProvider } = await import("@/components/ui/tooltip");
    const { WebAppShell } = await import("@/components/web-app/web-app-shell");
    const { ownSupabase, signOut } =
        await import("@/lib/supabase/browser-client");

    // The person's name rides in their token. Alice's /me answers at once, Bob's waits for the test, Carol's fails.
    let releaseBob = () => {};
    const bobHeld = new Promise<void>((resolve) => {
        releaseBob = resolve;
    });
    const asked: (keyof typeof people)[] = [];
    const json = (body: unknown, status = 200) =>
        new Response(JSON.stringify(body), {
            status,
            headers: { "content-type": "application/json" },
        });
    globalThis.fetch = async (input, init) => {
        const url = new URL(String(input), location.href);
        const token = new Headers(init?.headers).get("authorization") ?? "";
        const name: keyof typeof people = JSON.parse(
            Buffer.from(token.split(".")[1], "base64url").toString(),
        ).name;
        if (url.pathname === "/auth/v1/user") {
            return json({
                id: people[name],
                aud: "authenticated",
                role: "authenticated",
                app_metadata: {},
                user_metadata: {},
                created_at: "2026-12-01T00:00:00Z",
            });
        }
        if (url.pathname === "/auth/v1/logout")
            return new Response(null, { status: 204 });
        if (url.pathname === "/api/v1/me/capabilities")
            return json({ manage_fights: false, admin: name === "alice" });
        assert.equal(url.pathname, "/api/v1/me");
        asked.push(name);
        if (name === "carol")
            return json({ error: "Profile failed to load" }, 500);
        if (name === "bob") await bobHeld;
        return json({
            user_id: people[name],
            handle: name,
            display_name: name.toUpperCase(),
            handle_set_at: null,
            referral_code: people[name],
            avatar: null,
        });
    };
    const signIn = (name: keyof typeof people) =>
        act(async () => {
            await ownSupabase.auth.setSession({
                access_token: [
                    base64({ alg: "HS256", typ: "JWT" }),
                    base64({
                        sub: people[name],
                        name,
                        exp: Math.floor(Date.now() / 1000) + 3600,
                    }),
                    base64("signature"),
                ].join("."),
                refresh_token: `${name}-refresh`,
            });
        });
    const page = () => document.body.textContent ?? "";
    const waitFor = async (what: string, done: () => boolean) => {
        const deadline = Date.now() + 5000;
        while (!done()) {
            if (Date.now() > deadline)
                assert.fail(`Never showed ${what}. The page shows: ${page()}`);
            await act(() => new Promise((resolve) => setTimeout(resolve, 10)));
        }
    };

    const root = createRoot(
        document.body.appendChild(document.createElement("div")),
    );
    t.after(async () => {
        await act(async () => root.unmount());
        await ownSupabase.auth.dispose();
        await GlobalRegistrator.unregister();
    });
    await act(async () =>
        root.render(
            <PathnameContext.Provider value="/app">
                <TooltipProvider>
                    <WebAppShell>
                        <p>Fights list</p>
                    </WebAppShell>
                </TooltipProvider>
            </PathnameContext.Provider>,
        ),
    );
    await waitFor("the sign-in card", () =>
        page().includes("Sign in to FitFight"),
    );

    await signIn("alice");
    await waitFor("Alice's sidebar", () => page().includes("@alice") && page().includes("Admin"));

    // Alice signs out, then Bob signs in while his profile is still loading.
    await act(signOut);
    await waitFor("the sign-in card", () =>
        page().includes("Sign in to FitFight"),
    );
    await signIn("bob");
    await waitFor("Bob's profile request", () => asked.includes("bob"));
    assert.ok(!page().includes("@alice"), `Bob sees Alice: ${page()}`);
    assert.ok(document.querySelector('[aria-label="Loading"]'));
    assert.ok(!page().includes("Admin"));
    releaseBob();
    await waitFor("Bob's sidebar", () => page().includes("@bob"));

    assert.ok(!page().includes("Admin"));

    // Carol's session replaces Bob's with no sign-out in between, and her profile fails to load.
    await signIn("carol");
    await waitFor("the error card", () =>
        page().includes("Something went wrong"),
    );
    assert.ok(!page().includes("@bob"), `Carol sees Bob: ${page()}`);
    assert.ok(page().includes("Profile failed to load"));
});
