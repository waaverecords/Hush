import { Avatar as Base } from '@base-ui/react/avatar';
import { twMerge } from 'tailwind-merge';
import type { UIComponentProps } from './props';

type AvatarProps = UIComponentProps<Base.Root.Props, {
    label: string,
    color: AvatarColor,
}>;

const colors = {
    blue: 'bg-avatar-blue',
    red: 'bg-avatar-red',
    green: 'bg-avatar-green',
    purple: 'bg-avatar-purple',
    amber: 'bg-avatar-amber'
};
export type AvatarColor = keyof typeof colors;

export const Avatar = ({ label, color, className, ...props }: AvatarProps) =>
    <Base.Root
        className={twMerge(
            `
                shrink-0
                size-6
                grid place-items-center
                rounded-md
                text-sm font-semibold text-on-avatar uppercase
            `,
            colors[color],
            className
        )}
        {...props}
    >
        <Base.Fallback>{label[0]}</Base.Fallback>
    </Base.Root>;