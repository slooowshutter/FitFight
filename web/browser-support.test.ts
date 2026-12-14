import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import test from "node:test";

// Next.js builds the web app for Safari 12, Chrome 64 and Firefox 67 but adds no polyfill for these newer built-ins,
// so a browser without one (Safari 15, Chrome 109 on Windows 7) shows an error page instead of the screen.
const unsupported =
    /\.(?:toSorted|toReversed|toSpliced|findLast|findLastIndex)\(|\b(?:Object|Map)\.groupBy\(|\bArray\.fromAsync\(|\bPromise\.withResolvers\(/g;

test("Code that runs in the browser calls no built-in older browsers lack", () => {
    const web = new URL("./", import.meta.url);
    // Browser code is every "use client" file plus everything it imports from this repo, lib/ included.
    const queue = ["app", "components", "hooks", "lib"]
        .flatMap((folder) =>
            readdirSync(new URL(`${folder}/`, web), {
                recursive: true,
                encoding: "utf8",
            }).map((file) => `${folder}/${file}`),
        )
        .filter(
            (file) =>
                /\.tsx?$/.test(file) &&
                readFileSync(new URL(file, web), "utf8").startsWith(
                    '"use client";',
                ),
        );
    const browserFiles = new Set(queue);
    const found: string[] = [];
    for (const file of queue) {
        const source = readFileSync(new URL(file, web), "utf8");
        for (const match of source.matchAll(unsupported)) {
            const line = source.slice(0, match.index).split("\n").length;
            found.push(`${file}:${line} ${match[0]}`);
        }
        for (const [, specifier] of source.matchAll(
            /(?:^|\n)\s*(?:import|export)\s+(?!type\s)(?:[^"';]*?\sfrom\s+)?["']((?:@\/|\.)[^"']*)["']/g,
        )) {
            const base = specifier.startsWith("@/")
                ? new URL(specifier.slice(2), web)
                : new URL(specifier, new URL(file, web));
            const imported = ["", ".ts", ".tsx", "/index.ts", "/index.tsx"]
                .map((ending) => `${base.href}${ending}`)
                .find(
                    (href) => /\.tsx?$/.test(href) && existsSync(new URL(href)),
                );
            const relative = imported?.slice(web.href.length);
            if (relative && !browserFiles.has(relative)) {
                browserFiles.add(relative);
                queue.push(relative);
            }
        }
    }

    assert.ok(browserFiles.has("app/app/page.tsx"));
    assert.ok(browserFiles.has("lib/domain/fights/web-fight-view.ts"));
    assert.deepEqual(found, []);
});
