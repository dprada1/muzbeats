import { WifiOff } from 'lucide-react';

interface PayPalUnavailableFallbackProps {
    className?: string;
}

/**
 * Compact checkout-slot placeholder when the PayPal SDK or config cannot load
 * (offline, blocked script, missing client id). Sits between the total and
 * footer dividers on both the mobile bar and desktop summary card.
 */
export default function PayPalUnavailableFallback({
    className = '',
}: PayPalUnavailableFallbackProps) {
    return (
        <div
            role="status"
            className={`flex items-start gap-2.5 rounded-xl bg-zinc-800/60 px-3 py-2.5 ${className}`.trim()}
        >
            <WifiOff
                className="mt-0.5 h-3.5 w-3.5 shrink-0 text-zinc-500"
                aria-hidden
            />
            <div className="min-w-0">
                <p className="text-xs font-medium text-zinc-300">
                    PayPal could not be loaded
                </p>
                <p className="mt-0.5 text-[11px] leading-snug text-zinc-500">
                    Check your connection and try again.
                </p>
            </div>
        </div>
    );
}
