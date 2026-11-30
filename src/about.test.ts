import { describe, expect, it } from 'vitest';
import changelogMd from '../CHANGELOG.md?raw';
import { CHANGELOG, VERSION } from './about';
import pkg from '../package.json';

describe('バージョンと更新履歴', () => {
  it('package.json、画面、更新履歴の先頭、CHANGELOG.md のバージョンがそろっている', () => {
    expect(VERSION).toBe(pkg.version);
    expect(CHANGELOG[0].version).toBe(pkg.version);
    expect(changelogMd).toContain(`## ver ${pkg.version}（`);
  });
});
