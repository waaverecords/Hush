import { Button as Base, type ButtonProps } from '@base-ui/react/button';

const variants = {
    outline: 'rounded-md border border-field px-4 py-2 hover:bg-hover',
    primary: 'rounded-md bg-accent px-4 py-2 text-on-accent disabled:bg-selected disabled:text-muted',
    ghost: 'py-2 text-muted hover:text-ink'
};

export const Button = ({ variant = 'outline', className = '', ...props }: Omit<ButtonProps, 'className'> & { variant?: keyof typeof variants, className?: string }) =>
    <Base className={`${variants[variant]} ${className}`} {...props} />;
