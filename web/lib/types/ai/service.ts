import type {
    startBlendWorkflow,
    readBlendWorkflowRun,
} from "@/lib/blend/client";
import type {
    reserveAiRequest,
    claimAiRequestPoll,
    finishAiRequestAttempt,
    markAiSubmission,
} from "@/lib/supabase/queries/ai-requests-supabase-query";

export type AiRequestDependencies = {
    reserve: typeof reserveAiRequest;
    claim: typeof claimAiRequestPoll;
    finish: typeof finishAiRequestAttempt;
    submit: typeof markAiSubmission;
    start: typeof startBlendWorkflow;
    read: typeof readBlendWorkflowRun;
    /** Starts the request's background workflow, which reads the run until it settles. */
    watch: (requestId: string) => Promise<unknown>;
};
