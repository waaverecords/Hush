export type UIComponentProps<BaseProps, CustomProps = {}> =
    Omit<BaseProps, keyof CustomProps | 'children' | 'className' | 'style'>
    & CustomProps
    & { className?: string };