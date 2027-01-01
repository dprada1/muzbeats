import React, { useState, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import {
    FiX,
    FiMessageSquare,
    FiSend,
    FiTwitter,
    FiMail,
    FiLink,
} from 'react-icons/fi';
import { MdContentCopy } from 'react-icons/md';

const FOCUSABLE_SELECTOR =
    'a[href], button:not([disabled]), input:not([disabled]), textarea:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])';

export interface ShareDialogProps {
    url: string;
    title?: string;
    onClose: () => void;
}

export const ShareDialog: React.FC<ShareDialogProps> = ({
    url,
    title = 'Check this out',
    onClose,
}) => {
    const [copied, setCopied] = useState(false);
    const panelRef = useRef<HTMLDivElement>(null);

    // Close on Esc, keep Tab inside the dialog, restore focus on close
    useEffect(() => {
        const previouslyFocused = document.activeElement as HTMLElement | null;
        panelRef.current?.focus();

        const onKey = (e: KeyboardEvent) => {
            if (e.key === 'Escape') {
                onClose();
                return;
            }
            if (e.key !== 'Tab') return;

            const panel = panelRef.current;
            if (!panel) return;

            const focusable = Array.from(
                panel.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR),
            ).filter((el) => !el.hasAttribute('disabled') && el.tabIndex !== -1);

            if (focusable.length === 0) {
                e.preventDefault();
                panel.focus();
                return;
            }

            const first = focusable[0];
            const last = focusable[focusable.length - 1];
            const active = document.activeElement;

            if (e.shiftKey) {
                if (active === first || !panel.contains(active)) {
                    e.preventDefault();
                    last.focus();
                }
            } else if (active === last || !panel.contains(active)) {
                e.preventDefault();
                first.focus();
            }
        };

        window.addEventListener('keydown', onKey);
        return () => {
            window.removeEventListener('keydown', onKey);
            previouslyFocused?.focus();
        };
    }, [onClose]);

    // Disable background scrolling / interaction while the dialog is open
    useEffect(() => {
        const html = document.documentElement;
        const root = document.getElementById('root');
        const prevOverflow = html.style.overflow;
        html.style.overflow = 'hidden';
        root?.setAttribute('inert', '');
        return () => {
            html.style.overflow = prevOverflow;
            root?.removeAttribute('inert');
        };
    }, []);

    const handleCopy = async () => {
        try {
            await navigator.clipboard.writeText(url);
            setCopied(true);
            setTimeout(() => setCopied(false), 2000);
        } catch {
            // ignore
        }
    };

    const encodedUrl = encodeURIComponent(url);
    const encodedText = encodeURIComponent(title);
    const shareLinks = [
        {
            icon: <FiMessageSquare />,
            label: 'Chat',
            href: `sms:?&body=${encodedText}%20${encodedUrl}`,
            color: 'bg-green-500 hover:bg-green-600',
        },
        {
            icon: <FiSend />,
            label: 'Telegram',
            href: `https://t.me/share/url?url=${encodedUrl}&text=${encodedText}`,
            color: 'bg-[#0088cc] hover:bg-[#0077b3]',
        },
        {
            icon: <FiTwitter />,
            label: 'Twitter',
            href: `https://twitter.com/intent/tweet?url=${encodedUrl}&text=${encodedText}`,
            color: 'bg-[#1DA1F2] hover:bg-[#1a91da]',
        },
        {
            icon: <FiMail />,
            label: 'E-mail',
            href: `mailto:?subject=${encodedText}&body=${encodedUrl}`,
            color: 'bg-red-500 hover:bg-red-600',
        },
    ];

    // Portal to <body> so `position: fixed` is not trapped by virtualized
    // row transforms (`translateY`) or the beat card's `overflow-hidden`.
    return createPortal(
        <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="share-dialog-title"
            className="fixed inset-0 z-[100] flex items-center
                        justify-center p-4 sm:p-6"
            onClick={onClose}
        >
            <div className="absolute inset-0 bg-black/60" />
            <div
                ref={panelRef}
                tabIndex={-1}
                className="relative bg-card-bg bg-opacity-95 rounded-lg p-4
                            sm:p-6 w-full max-w-sm sm:max-w-md md:max-w-lg
                            text-gray-100 max-h-[85vh]
                            overflow-y-auto border border-white/10
                            focus:outline-none"
                onClick={(e) => e.stopPropagation()}
            >
                {/* Header */}
                <div className="flex justify-between items-center mb-3">
                    <h2 id="share-dialog-title" className="text-lg font-semibold">Share with</h2>
                    <button
                        onClick={onClose}
                        className="p-1 text-gray-400 hover:text-white
                                    cursor-pointer focus:outline-none"
                    >
                        <FiX size={20} />
                    </button>
                </div>

                {/* Icon links */}
                <div className="flex justify-around mb-4">
                    {shareLinks.map(({ icon, label, href, color }) => (
                        <a
                            key={label}
                            href={href}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="flex flex-col items-center gap-2 text-gray-300 hover:text-white focus:outline-none transition-colors cursor-pointer group"
                        >
                            <div className={`p-3 ${color} rounded-full text-white transition-colors shadow-lg group-hover:scale-110`}>
                                {icon}
                            </div>
                            <span className="text-xs font-medium">{label}</span>
                        </a>
                    ))}
                </div>

                {/* Copy link section */}
                <div className="text-center text-gray-400 text-xs mb-2">
                    Or share with link
                </div>
                <div className="space-y-3">
                    <div className="flex items-center gap-2">
                        <FiLink className="text-gray-400 shrink-0"/>
                        <input
                            type="text"
                            readOnly
                            value={url}
                            className="grow p-2.5 bg-waveform-bg border border-hover-dark rounded-md text-sm text-gray-100 overflow-x-auto focus:outline-none focus:border-gray-500 transition-colors"
                        />
                    </div>
                    <button
                        onClick={handleCopy}
                        className={`w-full flex items-center justify-center gap-2 px-4 py-2.5 rounded-md font-medium transition-all focus:outline-none cursor-pointer ${
                            copied
                                ? 'bg-green-600/80 hover:bg-green-600 text-white'
                                : 'bg-button-blue hover:bg-button-blue-hover text-white'
                        } shadow-lg active:scale-[0.98]`}
                    >
                        <MdContentCopy className="w-5 h-5" />
                        <span className="text-sm">
                            {copied ? 'Copied!' : 'Copy Link'}
                        </span>
                    </button>
                </div>
            </div>
        </div>,
        document.body,
    );
};
