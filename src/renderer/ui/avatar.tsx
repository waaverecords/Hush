import { Avatar as Base } from '@base-ui/react/avatar';

export const Avatar = ({ label, color }: { label: string, color: string }) =>
    <Base.Root
        className="grid size-6 shrink-0 place-items-center rounded-md text-sm font-semibold uppercase"
        style={{ background: color, color: 'white' }}
    >
        <Base.Fallback>{label[0]}</Base.Fallback>
    </Base.Root>;
