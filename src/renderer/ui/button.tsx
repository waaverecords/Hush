import { Button as Base } from '@base-ui/react/button';
import type { ReactNode } from 'react';
import { twMerge } from 'tailwind-merge';
import type { UIComponentProps } from './props';

type ButtonProps = UIComponentProps<Base.Props, {
    variant?: keyof typeof variants,
    children: ReactNode
}>;

const variants = {
    outline: `
        px-4 py-2
        rounded-md border border-field
        hover:bg-hover
    `,
    primary: `
        px-4 py-2
        rounded-md bg-accent
        text-on-accent
        disabled:bg-selected disabled:text-muted
    `,
    ghost: 'py-2 text-muted hover:text-ink'
};

export const Button = ({ variant = 'outline', className, ...props }: ButtonProps) =>
    <Base
        className={twMerge(variants[variant], className)}
        {...props}
    />;
