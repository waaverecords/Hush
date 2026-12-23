import { Dialog as Base } from '@base-ui/react/dialog';
import type { ReactNode } from 'react';
import { twMerge } from 'tailwind-merge';
import type { UIComponentProps } from './props';

type DialogProps = UIComponentProps<Base.Popup.Props, {
    open: boolean,
    onOpenChange: (open: boolean) => void,
    children: ReactNode
}>;

export const Dialog = ({ open, onOpenChange, className, children, ...props }: DialogProps) =>
    <Base.Root
        open={open}
        onOpenChange={onOpenChange}
    >
        <Base.Portal>
            <Base.Backdrop className={`
                fixed inset-0 z-20
                bg-backdrop backdrop-blur-xs
                [app-region:no-drag]
            `} />
            <Base.Popup
                className={twMerge(
                    `
                        fixed inset-0 z-20 m-auto
                        h-fit max-h-[calc(100%-6rem)] w-lg max-w-[calc(100%-4rem)]
                        flex flex-col overflow-hidden
                        rounded-lg border border-line bg-surface shadow-xl outline-none
                        text-ink
                        [app-region:no-drag]
                    `,
                    className
                )}
                {...props}
            >
                {children}
                <Base.Close
                    aria-label="Close"
                    className={`
                        absolute top-2.5 right-3
                        size-8
                        rounded-md
                        hover:bg-hover
                    `}
                >
                    ✕
                </Base.Close>
            </Base.Popup>
        </Base.Portal>
    </Base.Root>;

type DialogTitleProps = UIComponentProps<Base.Title.Props, { children: ReactNode }>;

export const DialogTitle = ({ className, ...props }: DialogTitleProps) =>
    <Base.Title
        className={twMerge('shrink-0 px-5 py-3 text-lg font-semibold', className)}
        {...props}
    />;