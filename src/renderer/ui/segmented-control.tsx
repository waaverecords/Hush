import { Radio } from '@base-ui/react/radio';
import { RadioGroup as Base } from '@base-ui/react/radio-group';
import type { ReactNode } from 'react';
import { twMerge } from 'tailwind-merge';
import type { UIComponentProps } from './props';

type SegmentedControlProps = UIComponentProps<Base.Props, { children: ReactNode }>;

export const SegmentedControl = ({ className, ...props }: SegmentedControlProps) =>
    <Base
        className={twMerge(
            `
                shrink-0
                flex gap-1
                p-1
                rounded-md border border-field
            `,
            className
        )}
        {...props}
    />;

type SegmentedControlItemProps = UIComponentProps<Radio.Root.Props, { children: ReactNode }>;

export const SegmentedControlItem = ({ className, ...props }: SegmentedControlItemProps) =>
    <Radio.Root
        className={twMerge(
            `
                px-3 py-1
                rounded-sm
                text-sm
                cursor-pointer
                hover:bg-hover
                data-checked:bg-selected
            `,
            className
        )}
        {...props}
    />;
