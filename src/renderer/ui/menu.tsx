import { Menu as Base } from '@base-ui/react/menu';
import type { ReactNode } from 'react';
import { twMerge } from 'tailwind-merge';
import type { UIComponentProps } from './props';

type MenuProps = UIComponentProps<Base.Trigger.Props, {
    trigger: ReactNode,
    children: ReactNode
}>;

export const Menu = ({ trigger, className, children, ...props }: MenuProps) => <Base.Root>
    <Base.Trigger
        className={twMerge(
            `
                min-w-0
                flex items-center gap-2
                px-2 py-1
                rounded-md
                font-semibold
                [app-region:no-drag]
                hover:bg-hover
            `,
            className
        )}
        {...props}
    >
        {trigger}
    </Base.Trigger>
    <Base.Portal>
        <Base.Positioner
            align="start"
            sideOffset={4}
            className="z-20 [app-region:no-drag]"
        >
            <Base.Popup className={`
                w-72
                p-1
                rounded-lg border border-line bg-surface shadow-xl outline-none
                text-ink
            `}>
                {children}
            </Base.Popup>
        </Base.Positioner>
    </Base.Portal>
</Base.Root>;

type MenuItemProps = UIComponentProps<Base.Item.Props, { children: ReactNode }>;

export const MenuItem = ({ className, ...props }: MenuItemProps) =>
    <Base.Item
        className={twMerge(
            `
                flex items-center gap-3
                p-2
                rounded-md outline-none
                data-highlighted:bg-hover
            `,
            className
        )}
        {...props}
    />;
