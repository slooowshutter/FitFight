import { z } from "zod";

/**
 * Marc and Rad, by the email Apple or Google gave at sign-in. An account's own email field never counts: staging
 * accepts email and password sign-ups without confirming the address.
 */
export const fitFightAdminEmailValues = ["marc@marclamy.com", "radhika.kanaskar@gmail.com"] as const;

/** Only emails from the account's Apple or Google sign-in (`auth.identities.identity_data`). */
export type FitFightAdminViewer = {
    emails: string[];
};

export const fitFightAdminIdentityRowSchema = z.object({
    email: z.string().nullable(),
});

/** `GET /api/v1/me/capabilities`. `admin` is additive: older apps ignore it. */
export const capabilitiesResponseSchema = z.object({
    manage_fights: z.boolean(),
    admin: z.boolean(),
});

export type FitFightAdminIdentityRow = z.infer<typeof fitFightAdminIdentityRowSchema>;
export type CapabilitiesResponse = z.infer<typeof capabilitiesResponseSchema>;

/**
 * The web app's Production switch: each staging account that may open production, and the production account it opens.
 * Account IDs, never usernames, because a username can change hands.
 */
export const productionAccountByStagingAccount: Record<string, string> = {
    "87434630-dd64-4465-b79b-fd99e35368be":
        "854ed9b9-5de9-4d85-b10e-e201deb999de",
};
