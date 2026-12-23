import { IconPalette } from '@tabler/icons-react';
import { SegmentedControl, SegmentedControlItem } from '../ui/segmented-control';
import { Section, setting } from './';

export default {
    appearance: {
        label: 'Appearance',
        icon: IconPalette,
        subSections: {
    
            colorMode: {
                label: 'Color mode',
                settings: {
    
                    colorMode: setting<'light' | 'dark' | 'system'>({
                        label: 'Color mode',
                        defaultValue: 'system',
                        control:
                            <SegmentedControl>
                                <SegmentedControlItem value="system">System</SegmentedControlItem>
                                <SegmentedControlItem value="light">Light</SegmentedControlItem>
                                <SegmentedControlItem value="dark">Dark</SegmentedControlItem>
                            </SegmentedControl>
                    }),
                }
            },
        },
    } satisfies Section
};