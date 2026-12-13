import type { readAiWorkflowRun, startAiWorkflow } from "@/lib/ai/runner";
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
    start: typeof startAiWorkflow;
    read: typeof readAiWorkflowRun;
    /** Starts the request's background workflow, which reads the run until it settles. */
    watch: (requestId: string) => Promise<unknown>;
};
