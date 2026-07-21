import { Caster } from './Caster';
import { EnvData, EnvGroup, ParseResult, ParseMetadata } from '../types';

export class Parser {
  static parse(envContent: string): ParseResult {
    const lines = envContent.split('\n');
    const result: EnvData = {};
    const metadata: ParseMetadata = {
      style: 'flat',
      keySourceMap: {},
      groups: []
    };

    let currentGroup: EnvGroup = result;
    let currentGroupPath: string[] = [];

    // Matches `<GROUP>` or `[GROUP]` at start, then key=value
    const INLINE_GROUP_RE = /^\s*[<[]\s*([^>\]\s]+)\s*[>\]\s]\s+([^=]+)=(.*)$/;
    const BLOCK_OPEN_RE = /^\s*[<[]\s*([^>\]\s]+)\s*[>\]\s]*$/;
    const BLOCK_CLOSE_RE = /^\s*<\/([^>]+)>\s*$|^\s*\[\/([^\]]+)\]\s*$/;

    for (let line of lines) {
      line = line.trim();

      if (!line || line.startsWith('#')) continue;

      const closeMatch = line.match(BLOCK_CLOSE_RE);
      if (closeMatch) {
        currentGroup = result;
        currentGroupPath = [];
        continue;
      }

      const inlineMatch = line.match(INLINE_GROUP_RE);
      if (inlineMatch) {
        const groupName = inlineMatch[1].trim();
        const key = inlineMatch[2].trim();
        let value = inlineMatch[3].trim();

        if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
          value = value.slice(1, -1);
        }

        if (!result[groupName]) {
          result[groupName] = {};
        }

        if (!metadata.groups.includes(groupName)) {
          metadata.groups.push(groupName);
        }

        metadata.style = 'grouped';

        (result[groupName] as EnvGroup)[key] = Caster.cast(value);
        const nestedKey = [groupName, key].join('.');
        const flatKey = [groupName, key].join('_');
        metadata.keySourceMap[nestedKey] = flatKey;

        continue;
      }

      const openMatch = line.match(BLOCK_OPEN_RE);
      if (openMatch) {
        const groupName = openMatch[1].trim();

        if (!result[groupName]) {
          result[groupName] = {};
        }

        if (!metadata.groups.includes(groupName)) {
          metadata.groups.push(groupName);
        }

        currentGroup = result[groupName] as EnvGroup;
        currentGroupPath = [groupName];
        metadata.style = 'grouped';
        continue;
      }

      const kvMatch = line.match(/^([^=]+)=(.*)$/);
      if (kvMatch) {
        const key = kvMatch[1].trim();
        let value = kvMatch[2].trim();

        if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
          value = value.slice(1, -1);
        }

        const castValue = Caster.cast(value);
        currentGroup[key] = castValue;

        const nestedKey = [...currentGroupPath, key].join('.');
        const flatKey = [...currentGroupPath, key].join('_');
        metadata.keySourceMap[nestedKey] = flatKey;
      }
    }

    const hasRootKeys = Object.keys(result).some(key =>
      typeof result[key] !== 'object' || Array.isArray(result[key])
    );
    if (metadata.groups.length > 0 && hasRootKeys) {
      metadata.style = 'mixed';
    }

    return { data: result, metadata };
  }
}
