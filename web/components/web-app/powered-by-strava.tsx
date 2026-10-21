import { cn } from "cn";

/**
 * Strava's official "Powered by Strava" logo, unchanged from docs/design/source/assets/strava: orange in Day, white
 * in Night. Strava's brand rules ask for it wherever Strava data shows, never larger than FitFight's own name.
 */
export function PoweredByStrava({ className }: { className?: string }) {
    return (
        <picture className={cn("block w-fit shrink-0", className)}>
            <source
                srcSet="/brand/strava/powered-by-strava-white.svg"
                media="(prefers-color-scheme: dark)"
            />
            <img
                src="/brand/strava/powered-by-strava-orange.svg"
                alt="Powered by Strava"
                width={365}
                height={37}
                className="h-3.5 w-auto"
            />
        </picture>
    );
}
