import type { ProviderId } from '../../shared/contract.ts';
import * as gmail from './gmail.ts';
import * as outlook from './outlook.ts';
import type { Provider } from './provider.ts';

export const providers: Record<ProviderId, Provider> = {
    gmail,
    outlook
};