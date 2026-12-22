import { Field } from '@base-ui/react/field';
import type { ReactNode } from 'react';

export const TextField = ({ label, children, ...props }: Field.Control.Props & { label: string, children?: ReactNode }) => <Field.Root>
    <Field.Label>{label}</Field.Label>
    <div className="relative mt-1 mb-3">
        <Field.Control className="w-full rounded-md border border-field py-2 pr-12 pl-3" {...props} />
        {children}
    </div>
</Field.Root>;
