import type { Icon } from '@tabler/icons-react';
import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import appearance from './appearance';
import { useEffect, useEffectEvent, useLayoutEffect, type ReactElement } from 'react';

export const settings = {
    ...appearance,
} satisfies Record<string, Section>;

export interface Section {
    label: string;
    icon: Icon;
    subSections: Record<string, {
        label: string,
        settings: Record<string, Setting<any>>
    }>;
}

export interface Setting<T> {
    label: string;
    description?: string;
    defaultValue: T;
    control: ReactElement<{
        value?: T,
        onValueChange?: (value: T) => void,
        'aria-label'?: string
    }>;
}

export function setting<T>(declaration: Setting<T>) {
    return declaration;
}

type Entry<T, Prefix extends string = ''> = {
    [K in keyof T & string]:
        T[K] extends Setting<infer Value> ? { key: `${Prefix}${K}`, value: Value }
        : T[K] extends { subSections: infer Children } | { settings: infer Children } ? Entry<Children, `${Prefix}${K}.`>
        : never
}[keyof T & string];
export type Settings = { [E in Entry<typeof settings> as E['key']]: E['value'] };

const settingDefaults = Object.fromEntries(
    Object.entries<Section>(settings).flatMap(([section, { subSections }]) =>
        Object.entries(subSections).flatMap(([subSection, { settings }]) =>
            Object.entries(settings).map(([key, { defaultValue }]) => [`${section}.${subSection}.${key}`, defaultValue])
        )
    )
) as Settings;

export const useSettings = create(persist(() => settingDefaults, { name: 'settings' }));

export const useSetting = <K extends keyof Settings>(key: K) => useSettings(state => state[key]);

const settingEffect = (useHook: typeof useEffect) => <K extends keyof Settings>(
    key: K,
    effect: (value: Settings[K]) => void | (() => void)
) => {
    const value = useSetting(key);
    const run = useEffectEvent(effect);
    useHook(() => run(value), [value]);
};

export const useSettingEffect = settingEffect(useEffect);
export const useSettingLayoutEffect = settingEffect(useLayoutEffect);