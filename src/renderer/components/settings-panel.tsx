import { cloneElement, useState } from 'react';
import { settings, useSettings, type Section, type Settings } from '../settings';
import { DialogTitle } from '../ui/dialog';

const sections = Object.entries<Section>(settings).map(([sectionKey, { label, icon, subSections }]) => ({
    label,
    icon,
    subSections: Object.entries(subSections).map(([subSectionKey, { label, settings }]) => ({
        label,
        settings: Object.entries(settings).map(([key, setting]) => ({ ...setting, key: `${sectionKey}.${subSectionKey}.${key}` as keyof Settings }))
    }))
}));

export function SettingsPanel() {
    const [current, setCurrent] = useState(sections[0].label), [search, setSearch] = useState('');
    const values = useSettings(), words = search.toLowerCase().split(/\s+/).filter(Boolean), searching = words.length > 0;

    const found = sections.map(section => ({
        label: section.label,
        icon: section.icon,
        subSections: section.subSections.map(({ label, settings }) => ({
            label,
            settings: settings.filter(setting => {
                const text = [section.label, label, setting.label, setting.description].join(' ').toLowerCase();
                return words.every(word => text.includes(word));
            })
        })).filter(({ settings }) => settings.length)
    }));
    const shown = found.filter(({ label, subSections }) => searching ? subSections.length : label === current);

    return <div className="flex min-h-0 flex-1">
        <nav className="w-56 shrink-0 overflow-y-auto border-r border-line p-2">
            <input
                type="search"
                aria-label="Search"
                placeholder="Search"
                value={search}
                onChange={event => setSearch(event.target.value)}
                className="mb-2 w-full rounded-md border border-field px-3 py-2"
            />
            {found.map(({ label, icon: Icon, subSections }) =>
                <button
                    key={label}
                    aria-current={!searching && label === current}
                    onClick={() => { setCurrent(label); setSearch(''); }}
                    className={`
                        w-full
                        flex items-center gap-2
                        px-3 py-2
                        rounded-md
                        text-left
                        ${!searching && label === current ? 'bg-selected' : 'hover:bg-hover'}
                    `}
                >
                    <Icon className="size-5 shrink-0" />
                    {label}
                    {searching && <span className="ml-auto text-muted">{subSections.flatMap(({ settings }) => settings).length}</span>}
                </button>
            )}
        </nav>
        <div className="flex min-w-0 flex-1 flex-col">
            <DialogTitle className="px-8">Settings</DialogTitle>
            <div className="flex min-h-0 flex-1 flex-col gap-8 overflow-y-auto px-8 py-4">
                {shown.flatMap(section => section.subSections.map(({ label, settings }) =>
                    <section key={`${section.label} ${label}`}>
                        {searching && <p className="text-sm text-muted">{section.label}</p>}
                        <h2 className="text-xl font-semibold">{label}</h2>
                        <div className="divide-y divide-line">
                            {settings.map(({ key, label, description, control }) =>
                                <div
                                    key={key}
                                    className="flex items-center justify-between gap-6 py-3"
                                >
                                    <div>
                                        <p>{label}</p>
                                        {description && <p className="text-sm text-muted">{description}</p>}
                                    </div>
                                    {cloneElement(control, {
                                        value: values[key],
                                        onValueChange: value => useSettings.setState({ [key]: value }),
                                        'aria-label': label
                                    })}
                                </div>
                            )}
                        </div>
                    </section>
                ))}
                {!shown.length && <p className="text-muted">No settings match “{search.trim()}”</p>}
            </div>
        </div>
    </div>;
}
