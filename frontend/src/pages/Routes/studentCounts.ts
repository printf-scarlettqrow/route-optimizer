import { studentCategoryKeys } from '../../types/routes';
import type {
  StudentCategory,
  StudentCategoryCounts,
  StudentCategoryInputs,
  StudentLevelDraft,
} from '../../types/routes';

const studentCategoryLabels: Record<StudentCategory, string> = {
  basica: 'Básica',
  media: 'Media',
  parvulos: 'Párvulos',
  laboral: 'Laboral',
};

export const studentCategoryFields = studentCategoryKeys.map((key) => ({
  key,
  label: studentCategoryLabels[key],
}));

export const emptyStudentCategoryInputs: StudentCategoryInputs = {
  basica: '',
  media: '',
  parvulos: '',
  laboral: '',
};

export const emptyStudentCategoryCounts = (): StudentCategoryCounts => ({
  basica: 0,
  media: 0,
  parvulos: 0,
  laboral: 0,
});

export const isStudentCountText = (value: string) =>
  value.trim() !== '' && Number.isSafeInteger(Number(value)) && Number(value) >= 0;

/** Category inputs may be left blank; blank counts as zero. */
const validStudentCategoryInput = (value: string) => value.trim() === '' || isStudentCountText(value);

export function parseStudentCategoryInputs(inputs: StudentCategoryInputs): StudentCategoryCounts | null {
  if (!studentCategoryKeys.every((key) => validStudentCategoryInput(inputs[key]))) return null;
  return Object.fromEntries(
    studentCategoryKeys.map((key) => [key, Number(inputs[key])]),
  ) as StudentCategoryCounts;
}

export const sumStudentCategoryCounts = (counts: StudentCategoryCounts) =>
  studentCategoryKeys.reduce((sum, key) => sum + counts[key], 0);

export function sumStudentCategoryInputs(inputs: StudentCategoryInputs): number | null {
  const counts = parseStudentCategoryInputs(inputs);
  return counts ? sumStudentCategoryCounts(counts) : null;
}

export const sumStudentLevelRows = (rows: StudentLevelDraft[]) =>
  rows.reduce((sum, row) => sum + Number(row.count), 0);

/** Total of a stop–school assignment, or null while any row is incomplete. */
export function studentLevelRowsTotal(rows: StudentLevelDraft[]): number | null {
  return rows.length && rows.every((row) => isStudentCountText(row.count)) ? sumStudentLevelRows(rows) : null;
}

export const hasRepeatedLevels = (rows: StudentLevelDraft[]) =>
  new Set(rows.map((row) => row.level)).size !== rows.length;
