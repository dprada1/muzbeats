import { Component, type ErrorInfo, type ReactNode } from 'react';

const CHUNK_RELOAD_FLAG = 'muzbeats:chunk-reload-at';
const CHUNK_RELOAD_COOLDOWN_MS = 10_000;

/** Lazy route chunks fail to load after a deploy or a Vite dep re-optimize; a reload fetches fresh ones. */
function isChunkLoadError(error: Error): boolean {
    return /Failed to fetch dynamically imported module|Importing a module script failed|error loading dynamically imported module|Outdated Optimize Dep/i.test(
        error.message
    );
}

/** Reload once per cooldown window so a chunk that is truly missing cannot loop forever. */
function tryReloadForChunkError(): boolean {
    const last = Number(sessionStorage.getItem(CHUNK_RELOAD_FLAG) ?? 0);
    if (Date.now() - last < CHUNK_RELOAD_COOLDOWN_MS) {
        return false;
    }
    sessionStorage.setItem(CHUNK_RELOAD_FLAG, String(Date.now()));
    window.location.reload();
    return true;
}

type ErrorBoundaryProps = {
    children: ReactNode;
    /** Short label for logs, e.g. "page" or "app". */
    scope: string;
};

type ErrorBoundaryState = {
    error: Error | null;
};

/**
 * Catches render errors below it so one crashing component shows a recovery
 * message instead of unmounting the whole app (a blank black screen).
 */
export default class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
    state: ErrorBoundaryState = { error: null };

    static getDerivedStateFromError(error: Error): ErrorBoundaryState {
        return { error };
    }

    componentDidCatch(error: Error, info: ErrorInfo): void {
        if (isChunkLoadError(error) && tryReloadForChunkError()) {
            return;
        }
        console.error(`[ErrorBoundary:${this.props.scope}]`, error, info.componentStack);
    }

    render(): ReactNode {
        const { error } = this.state;
        if (!error) {
            return this.props.children;
        }

        return (
            <div className="pt-24 px-4 flex justify-center" role="alert">
                <div className="max-w-lg w-full bg-card-secondary rounded-2xl p-6 text-center space-y-4">
                    <h1 className="text-2xl font-bold text-white">Something went wrong</h1>
                    <p className="text-zinc-400">
                        This page hit an unexpected error. Reloading usually fixes it.
                    </p>
                    <button
                        onClick={() => window.location.reload()}
                        className="px-5 py-3 rounded-full bg-button-yellow text-black font-semibold
                            hover:bg-button-yellow-hover active:scale-[1.02] transition no-ring cursor-pointer"
                    >
                        Reload
                    </button>
                    {import.meta.env.DEV && (
                        <pre className="text-left text-xs text-red-400 whitespace-pre-wrap break-words max-h-64 overflow-auto bg-black/40 rounded-lg p-3">
                            {error.message}
                            {'\n\n'}
                            {error.stack}
                        </pre>
                    )}
                </div>
            </div>
        );
    }
}
