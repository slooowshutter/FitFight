import type { NextConfig } from "next";
import { withWorkflow } from "workflow/next";

const nextConfig: NextConfig = {
    poweredByHeader: false,
    // The admin's Production switch on a staging web app (lib/supabase/browser-client.ts): production's API on the
    // same origin, so the browser needs no CORS. The caller's production login authorizes every request there.
    async rewrites() {
        return [
            // `next dev`'s Admin proxies (app/api/v1/dev) stay on this server; they read through the preview server.
            {
                source: "/api/production/v1/dev/:path*",
                destination: "/api/v1/dev/:path*",
            },
            {
                source: "/api/production/v1/:path*",
                destination: "https://fitfight.app/api/v1/:path*",
            },
        ];
    },
};

// The Workflow SDK compiles the AI workflows (lib/ai/workflows.ts) and serves their runs under /.well-known/workflow.
export default withWorkflow(nextConfig);
