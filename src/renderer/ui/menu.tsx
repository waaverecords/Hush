import { Menu as Base } from '@base-ui/react/menu';
import type { ReactNode } from 'react';

export const Menu = ({ trigger, children }: { trigger: ReactNode, children: ReactNode }) => <Base.Root>
    <Base.Trigger className="flex min-w-0 items-center gap-2 rounded-md px-2 py-1 font-semibold hover:bg-hover [app-region:no-drag]">{trigger}</Base.Trigger>
    <Base.Portal>
        <Base.Positioner align="start" sideOffset={4} className="z-20 [app-region:no-drag]">
            <Base.Popup className="w-72 rounded-lg border border-line bg-surface p-1 text-ink shadow-xl outline-none">{children}</Base.Popup>
        </Base.Positioner>
    </Base.Portal>
</Base.Root>;

export const MenuItem = (props: Base.Item.Props) => <Base.Item className="flex items-center gap-3 rounded-md p-2 outline-none data-highlighted:bg-hover" {...props} />;
