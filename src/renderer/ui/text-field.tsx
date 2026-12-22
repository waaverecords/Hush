import { Field } from '@base-ui/react/field';
import type { ReactNode } from 'react';
import { twMerge } from 'tailwind-merge';
import type { UIComponentProps } from './props';

type TextFieldProps = UIComponentProps<Field.Control.Props, {
    label: string,
    trailing?: ReactNode
}>;

export const TextField = ({ label, trailing, className, ...props }: TextFieldProps) =>
    <Field.Root>
        <Field.Label>{label}</Field.Label>
        <div className="relative mt-1 mb-3">
            <Field.Control
                className={twMerge(
                    `
                        w-full
                        py-2 pr-12 pl-3
                        rounded-md border border-field
                    `,
                    className
                )}
                {...props}
            />
            {trailing}
        </div>
    </Field.Root>;