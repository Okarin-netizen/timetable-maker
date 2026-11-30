import type { SchoolData, SchoolType, Settings } from './types';
import { DEFAULT_SOFT } from './types';
import { JUNIOR_SUBJECTS } from './sample';

export const SCHOOL_TYPE_LABEL: Record<SchoolType, string> = {
  elementary: '小学校',
  junior: '中学校',
  high: '高等学校',
};

export function defaultSettings(type: SchoolType = 'junior'): Settings {
  return {
    schoolName: '',
    schoolType: type,
    days: ['月', '火', '水', '木', '金'],
    periodsPerDay: type === 'elementary' ? [5, 6, 6, 5, 6] : [5, 6, 6, 6, 6],
  };
}

export function emptyData(): SchoolData {
  return { version: 1, settings: defaultSettings(), subjects: JUNIOR_SUBJECTS.map((s) => ({ ...s })), classes: [], teachers: [], lessons: [], meetings: [], rooms: [], soft: structuredClone(DEFAULT_SOFT) };
}

let counter = 0;
export const newId = (prefix: string) => `${prefix}${Date.now().toString(36)}${(counter++).toString(36)}`;
