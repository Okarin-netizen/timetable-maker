import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { CHANGELOG, VERSION } from './about';
import pkg from '../package.json';

describe('バージョンと更新履歴', () => {
  it('package.json、画面、更新履歴の先頭、CHANGELOG.md のバージョンがそろっている', () => {
    expect(VERSION).toBe(pkg.version);
    expect(CHANGELOG[0].version).toBe(pkg.version);
    expect(readFileSync('CHANGELOG.md', 'utf8')).toContain(`## ver ${pkg.version}（`);
  });
});
