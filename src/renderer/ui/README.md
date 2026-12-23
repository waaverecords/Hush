# ui components

Every component in this folder follows this recipe.

## Recipe

```tsx
import { Button as Base } from '@base-ui/react/button';
import type { ReactNode } from 'react';
import { twMerge } from 'tailwind-merge';
import type { UIComponentProps } from './props';

type ButtonProps = UIComponentProps<Base.Props, {
    variant?: keyof typeof variants,
    children: ReactNode
}>;

const variants = {
    outline: 'border border-field hover:bg-hover',
    primary: 'bg-accent text-on-accent'
};

export const Button = ({ variant = 'outline', className, ...props }: ButtonProps) =>
    <Base
        className={twMerge(
            'px-4 py-2 rounded-md',
            variants[variant],
            className
        )}
        {...props}
    />;
```

```ts
// props.ts
export type UIComponentProps<BaseProps, CustomProps = {}> = Omit<BaseProps, keyof CustomProps | 'children' | 'className' | 'style'> & CustomProps & { className?: string };
```

## Rules

1. **Main element.** Each component has one: the element a caller most likely means when using it. `className` and native props both go there.

   | Component | Main element |
   | --- | --- |
   | Avatar | the avatar |
   | Button | the button |
   | Dialog | the popup |
   | DialogTitle | the title |
   | Menu | the trigger |
   | MenuItem | the item |
   | SegmentedControl | the group |
   | SegmentedControlItem | the item |
   | TextField | the input |

2. **className.** Always accepted, any class allowed, and the caller wins. Merge with `twMerge(own, variant, className)`, `className` last.
3. **classNames.** Styles the other elements, keyed by role: `classNames={{ root: 'mt-4' }}`. The outermost element is `root`. Add the prop, and each key, only when a caller needs it. It never has a key for the main element.
4. **Native props.** Accept all of the main element's props through `UIComponentProps` and spread them. This covers `ref`, `disabled`, `aria-*` and events. Don't rename them. A custom prop with the same name replaces the native one.
5. **No style.** Callers can't pass `style`.
6. **Look.** Use the same names everywhere: `variant` for overall look, `size` for scale, `color` for hue. Each is a string union with a class map. `variant` and `size` have a default. Add one only once a second look exists. Booleans are for state (`disabled`), never for looks.
7. **Color.** Use theme tokens only, never hex values or CSS colors. `color` exists only where the caller chooses the hue, and takes a name: `color="blue"`. Write mapped classes in full (`'bg-avatar-blue'`, not `` `bg-avatar-${color}` ``), or Tailwind won't generate them.
8. **Content.** `children` is the main content. `UIComponentProps` removes the native one, so declare it only if the component renders it. Any other spot is a `ReactNode` prop named by role: `trigger`, `trailing`. Text the component itself uses is a `string` prop: `label`.
9. **Props type.** Name it `<Component>Props` and build it with `UIComponentProps<BaseProps, CustomProps>`. The main component's props type is the first thing after the imports, before class maps and other constants. Inner components, such as `MenuItem`, come after the main component, each with its props type directly above it. Leave out `CustomProps` if there are no custom props. Export it only when another file needs it.

## Formatting

An element with one prop stays on one line. With two or more, each prop gets its own line, and so does the closing `>` or `/>`. A spread counts as a prop. Adding or removing a prop then only changes that prop's line in git. The `hush/jsx-props` lint rule checks this; `npx oxlint --fix` corrects it.

Nothing follows the `>` on a line that starts with the end of an opening tag: never `>{children}</Base.Root>` or `` `}>{children}</Base.Popup> ``. The children go on their own lines, and so does the closing tag.

```tsx
<Base.Fallback className="text-sm">{label[0]}</Base.Fallback>

<Base.Root
    className={twMerge('size-6 grid', className)}
    {...props}
>
    {children}
</Base.Root>

<Base.Popup className={`
    w-72
    p-1
    rounded-lg border border-line bg-surface shadow-xl outline-none
    text-ink
`}>
    {children}
</Base.Popup>
```

## Tailwind classes

**Order.** Classes go in group order, layout first, then look:

| | Group | Covers | Example |
| --- | --- | --- | --- |
| 1 | Placement | position, inset, z-index, margin, how it behaves in its parent | `absolute top-2 z-10 mt-1 shrink-0` |
| 2 | Size | width, height, min, max | `w-full min-w-0` |
| 3 | Inner layout | display, flex, grid, gap, alignment, overflow | `flex items-center gap-2` |
| 4 | Padding | padding | `px-2 py-1` |
| 5 | Surface | background, border, radius, shadow, outline | `rounded-md border border-field` |
| 6 | Text | size, weight, color, transform, truncate | `text-sm font-semibold text-muted` |
| 7 | Other | cursor, select, transition, `[app-region:...]` | `cursor-pointer` |
| 8 | States | anything with a condition: `hover:`, `disabled:`, `data-*:` | `hover:bg-hover` |

**Within a group.** The class that sets things up comes first, then its details: `flex items-center`, `border border-field`. For sides, x comes before y, and single sides go top, right, bottom, left.

**Splitting.** Up to 5 classes stay on one line, still in group order. With more than 5, use a template with one line per group, skipping empty groups. Each state gets its own line. This also applies to class maps and to a plain `className`.

```tsx
<div className="relative mt-1 mb-3">

const variants = {
    primary: `
        px-4 py-2
        rounded-md bg-accent
        text-on-accent
        hover:bg-hover
        disabled:bg-selected disabled:text-muted
    `
};
```

**twMerge.** Keep it on one line with one or two short parameters. With three or more, or when one of them is a split class list, each parameter gets its own line.

```tsx
className={twMerge(variants[variant], className)}

className={twMerge(
    `
        w-full
        py-2 pr-12 pl-3
        rounded-md border border-field
    `,
    className
)}
```
