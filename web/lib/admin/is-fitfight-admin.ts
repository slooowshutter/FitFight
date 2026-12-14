import {
    fitFightAdminEmailValues,
    type FitFightAdminViewer,
} from "@/lib/types/admin/fitfight-admin";

export function isFitFightAdmin(viewer: FitFightAdminViewer): boolean {
    return viewer.emails.some((email) =>
        fitFightAdminEmailValues.some(
            (admin) => admin === email.trim().toLowerCase(),
        ),
    );
}
