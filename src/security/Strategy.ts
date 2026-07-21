import { EnvData } from '../types';

export interface IStrategy {
  apply(target: NodeJS.ProcessEnv, data: EnvData): void;
}
