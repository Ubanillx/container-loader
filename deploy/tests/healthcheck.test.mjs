import assert from "node:assert/strict";
import { test } from "node:test";

const page = '<script src="/_next/static/chunks/app.js" async=""></script>';
for (const scenario of ["healthy", "missing-page", "page-error", "missing-entry", "missing-asset", "asset-error", "database-error", "bad-database-body", "unauthenticated", "network-error"]) {
    test(scenario, async () => {
        const original = globalThis.fetch;
        const oldExit = process.exitCode;
        const log = console.error;
        const errors = [];
        console.error = (message) => errors.push(message);
        globalThis.fetch = async (url) => {
            if (scenario === "network-error") throw new Error("connection refused");
            const path = new URL(url).pathname;
            if (path === "/") return new Response(scenario === "missing-page" ? "" : scenario === "missing-entry" ? "/_next/static/" : page, { status: scenario === "page-error" ? 500 : 200 });
            if (path === "/_next/static/chunks/app.js") return new Response("// js", {
                status: scenario === "asset-error" ? 404 : 200,
                headers: { "content-type": scenario === "missing-asset" ? "text/html" : "text/javascript" },
            });
            if (path === "/api/health") return Response.json(
                scenario === "bad-database-body" ? { ok: true, db: "error" } : { ok: true, db: "ok" },
                { status: scenario === "database-error" ? 500 : scenario === "unauthenticated" ? 401 : 200 },
            );
            throw new Error(`Unexpected URL: ${url}`);
        };
        try {
            process.exitCode = 0;
            await import(`../healthcheck.mjs?test=${scenario}`);
            assert.equal(process.exitCode, scenario === "healthy" ? 0 : 1);
            assert.equal(errors.length, scenario === "healthy" ? 0 : 1);
        } finally {
            globalThis.fetch = original;
            console.error = log;
            process.exitCode = oldExit;
        }
    });
}
