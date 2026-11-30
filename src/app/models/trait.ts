import { Entry } from './entry';

export interface Trait {
  name: string;
  leadin: string;
  text: string[];
  entries: Entry[];
}
